import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { runWithOrgContext } from "db";
import {
  InvalidClientError,
  InvalidGrantError,
  InvalidScopeError,
  InvalidTargetError,
  ServerError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { AuthenticatedUser } from "../../auth/auth.types";
import { UserService } from "../../auth/user.service";
import { registeredOrganization } from "../../auth/workspace";
import { McpGoogleService } from "./mcp-google.service";
import {
  BROWSER_STATE_TTL_MS,
  CLAUDE_REDIRECT,
  McpOAuthConfig,
  QUERY_SCOPE,
} from "./mcp-oauth.config";

const CODE_TTL_MS = 60_000;
const TOKEN_TTL_SECONDS = 3600;
const MAX_PENDING = 1024;

interface PendingAuthorization {
  clientState?: string;
  challenge: string;
}

interface GrantIdentity {
  sub: string;
  organizationId: string;
}

type BrowserState =
  | {
      stage: "google";
      browserSecret: string;
      nonce: string;
      authorization: PendingAuthorization;
    }
  | {
      stage: "consent";
      browserSecret: string;
      identity: GrantIdentity;
      authorization: PendingAuthorization;
    };

type GoogleSignInResult =
  | { kind: "redirect"; url: string }
  | { kind: "consent"; state: string };

class ExpiringStore<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  issue(value: T, ttlMs: number): string {
    const now = Date.now();
    for (const [key, record] of this.entries) {
      if (record.expiresAt <= now) this.entries.delete(key);
    }
    if (this.entries.size >= MAX_PENDING) {
      throw new ServerError("Authorization is temporarily unavailable");
    }
    const key = randomToken();
    this.entries.set(key, { value, expiresAt: now + ttlMs });
    return key;
  }

  get(key: string): T | undefined {
    const record = this.entries.get(key);
    if (record && record.expiresAt > Date.now()) return record.value;
    this.entries.delete(key);
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}

function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

function sameSecret(left: string, right: string): boolean {
  const given = Buffer.from(left);
  const expected = Buffer.from(right);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

@Injectable()
export class McpOAuthService {
  private readonly browser = new ExpiringStore<BrowserState>();
  private readonly codes = new ExpiringStore<
    PendingAuthorization & GrantIdentity
  >();

  constructor(
    private readonly config: McpOAuthConfig,
    private readonly google: McpGoogleService,
    private readonly users: UserService,
    private readonly jwt: JwtService,
  ) {}

  start(input: {
    client_id: string;
    state?: string;
    code_challenge: string;
    resource?: string;
    scope?: string;
  }): { browserSecret: string; googleUrl: string } {
    this.checkClient(input.client_id, input.resource);
    if (input.scope !== undefined && input.scope !== QUERY_SCOPE) {
      throw new InvalidScopeError("Unsupported scope");
    }

    const browserSecret = randomToken();
    const nonce = randomToken();
    const state = this.browser.issue(
      {
        stage: "google",
        browserSecret,
        nonce,
        authorization: {
          clientState: input.state,
          challenge: input.code_challenge,
        },
      },
      BROWSER_STATE_TTL_MS,
    );
    return { browserSecret, googleUrl: this.google.authorize(state, nonce) };
  }

  async finishGoogle(
    state: string,
    browserSecret: string,
    code: string | undefined,
  ): Promise<GoogleSignInResult> {
    const pending = this.takeBrowserState(state, browserSecret, "google");
    let identity: GrantIdentity;
    try {
      if (!code) throw new UnauthorizedException();
      const verified = await this.google.verifyIdentity(code, pending.nonce);
      const organizationId = registeredOrganization(verified);
      const user = await this.users.findByGoogleSub(verified.googleSub);
      if (
        !user ||
        user.organizationId !== organizationId ||
        user.email.toLowerCase() !== verified.email.toLowerCase()
      ) {
        throw new UnauthorizedException();
      }
      identity = { sub: user.id, organizationId };
    } catch {
      return {
        kind: "redirect",
        url: this.claudeCallback(pending.authorization, {
          error: "access_denied",
        }),
      };
    }

    const consent = this.browser.issue(
      {
        stage: "consent",
        browserSecret,
        identity,
        authorization: pending.authorization,
      },
      BROWSER_STATE_TTL_MS,
    );
    return { kind: "consent", state: consent };
  }

  finishConsent(
    state: string,
    browserSecret: string,
    approved: boolean,
  ): string {
    const { authorization, identity } = this.takeBrowserState(
      state,
      browserSecret,
      "consent",
    );
    if (!approved)
      return this.claudeCallback(authorization, { error: "access_denied" });

    const code = this.codes.issue(
      { ...authorization, ...identity },
      CODE_TTL_MS,
    );
    return this.claudeCallback(authorization, { code });
  }

  exchange(input: {
    client_id: string;
    code: string;
    redirect_uri: string;
    code_verifier: string;
    resource?: string;
  }): {
    access_token: string;
    token_type: "Bearer";
    expires_in: number;
    scope: string;
  } {
    this.checkClient(input.client_id, input.resource);
    const grant = this.codes.get(input.code);
    const challenge = createHash("sha256")
      .update(input.code_verifier)
      .digest("base64url");
    if (
      !grant ||
      input.redirect_uri !== CLAUDE_REDIRECT ||
      !sameSecret(challenge, grant.challenge)
    ) {
      throw new InvalidGrantError(
        "Invalid authorization code, redirect URI or PKCE verifier",
      );
    }

    // Consume synchronously before signing, so parallel token requests cannot reuse it.
    this.codes.delete(input.code);
    const { origin, resource, tokenSecret, clientId } = this.config.require();
    return {
      access_token: this.jwt.sign(
        {
          sub: grant.sub,
          organizationId: grant.organizationId,
          scope: QUERY_SCOPE,
          client_id: clientId,
        },
        {
          secret: tokenSecret,
          algorithm: "HS256",
          issuer: origin,
          audience: resource,
          expiresIn: TOKEN_TTL_SECONDS,
        },
      ),
      token_type: "Bearer",
      expires_in: TOKEN_TTL_SECONDS,
      scope: QUERY_SCOPE,
    };
  }

  async authenticate(token: string): Promise<AuthenticatedUser> {
    const { origin, resource, tokenSecret, clientId } = this.config.require();
    let claims: {
      sub?: unknown;
      organizationId?: unknown;
      scope?: unknown;
      client_id?: unknown;
      exp?: unknown;
    };
    try {
      claims = this.jwt.verify(token, {
        secret: tokenSecret,
        algorithms: ["HS256"],
        issuer: origin,
        audience: resource,
      });
    } catch {
      throw new UnauthorizedException();
    }
    const { sub, organizationId, scope, client_id, exp } = claims;
    if (
      !isNonEmptyString(sub) ||
      !isNonEmptyString(organizationId) ||
      typeof exp !== "number" ||
      scope !== QUERY_SCOPE ||
      client_id !== clientId
    ) {
      throw new UnauthorizedException();
    }
    const user = await runWithOrgContext(organizationId, () =>
      this.users.findById(sub),
    );
    if (!user || user.organizationId !== organizationId) {
      throw new UnauthorizedException();
    }

    return { id: user.id, organizationId, email: user.email, role: user.role };
  }

  private takeBrowserState<S extends BrowserState["stage"]>(
    key: string,
    secret: string,
    stage: S,
  ) {
    const pending = this.browser.get(key);
    if (
      !pending ||
      pending.stage !== stage ||
      !sameSecret(secret, pending.browserSecret)
    ) {
      throw new UnauthorizedException("Invalid or expired connector sign-in");
    }
    this.browser.delete(key);
    return pending as Extract<BrowserState, { stage: S }>;
  }

  private checkClient(clientId: string, resource: string | undefined): void {
    const config = this.config.require();
    if (clientId !== config.clientId)
      throw new InvalidClientError("Unknown client");
    if (resource !== undefined && resource !== config.resource) {
      throw new InvalidTargetError("Unsupported resource");
    }
  }

  private claudeCallback(
    authorization: PendingAuthorization,
    result: { code: string } | { error: string },
  ): string {
    const callback = new URL(CLAUDE_REDIRECT);
    if (authorization.clientState !== undefined)
      callback.searchParams.set("state", authorization.clientState);
    for (const [key, value] of Object.entries(result))
      callback.searchParams.set(key, value);
    return callback.href;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}
