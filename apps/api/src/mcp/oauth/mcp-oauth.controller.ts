import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Header,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { CookieOptions, Request, Response } from "express";
import {
  InvalidClientError,
  InvalidRequestError,
  OAuthError,
  ServerError,
  UnsupportedGrantTypeError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type {
  OAuthMetadata,
  OAuthProtectedResourceMetadata,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { z } from "zod";
import {
  BROWSER_STATE_TTL_MS,
  CLAUDE_REDIRECT,
  CONSENT_PATH,
  GOOGLE_CALLBACK_PATH,
  MCP_HTTP_PATH,
  McpOAuthConfig,
  QUERY_SCOPE,
} from "./mcp-oauth.config";
import { McpOAuthService } from "./mcp-oauth.service";

const BROWSER_COOKIE = "__Host-cortex-mcp";
const BROWSER_COOKIE_OPTIONS: CookieOptions = {
  path: "/",
  httpOnly: true,
  secure: true,
  sameSite: "lax",
};

const flowToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const baseClient = z.object({
  client_id: z.string().min(1),
  resource: z.string().optional(),
});
const clientState = z.string().min(1).max(2048).optional();
const authorization = baseClient.extend({
  response_type: z.literal("code"),
  redirect_uri: z.literal(CLAUDE_REDIRECT),
  code_challenge_method: z.literal("S256"),
  code_challenge: flowToken,
  scope: z.string().optional(),
  state: clientState,
});
const tokenInput = baseClient.extend({
  grant_type: z.literal("authorization_code"),
  code: flowToken,
  redirect_uri: z.string(),
  code_verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
  client_secret: z.literal("").optional(),
});
const googleCallback = z.object({
  state: flowToken,
  code: z.string().min(1).max(2048).optional(),
});
const consentInput = z.object({
  state: flowToken,
  decision: z.enum(["approve", "deny"]),
});

function browserCookie(req: Request): string {
  const match = req.headers.cookie
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(BROWSER_COOKIE + "="));
  return match?.slice(BROWSER_COOKIE.length + 1) ?? "";
}

function oauthFailure(res: Response, error: unknown): void {
  if (!(error instanceof OAuthError)) throw error;
  res
    .status(error instanceof ServerError ? 503 : 400)
    .json(error.toResponseObject());
}

function consentPage(state: string): string {
  // The only dynamic value is a server-generated base64url token.
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Connect Claude to Cortex</title>
</head>
<body>
  <main>
    <h1>Connect Claude to Cortex</h1>
    <p>Allow Claude to search Cortex and receive context and citations permitted by your Organization’s Policy. You’ll return to <strong>claude.ai</strong>.</p>
    <form method="post" action="${CONSENT_PATH}">
      <input type="hidden" name="state" value="${state}">
      <button name="decision" value="approve">Allow read access</button>
      <button name="decision" value="deny">Cancel</button>
    </form>
  </main>
</body>
</html>`;
}

@Controller()
export class McpOAuthController {
  constructor(
    private readonly config: McpOAuthConfig,
    private readonly oauth: McpOAuthService,
  ) {}

  @Get(".well-known/oauth-protected-resource" + MCP_HTTP_PATH)
  resourceMetadata(): OAuthProtectedResourceMetadata {
    const { origin, resource } = this.config.require();
    return {
      resource,
      authorization_servers: [origin],
      bearer_methods_supported: ["header"],
      scopes_supported: [QUERY_SCOPE],
      resource_name: "Cortex",
    };
  }

  @Get(".well-known/oauth-authorization-server")
  serverMetadata(): OAuthMetadata {
    const { origin } = this.config.require();
    return {
      issuer: origin,
      authorization_endpoint: origin + "/authorize",
      token_endpoint: origin + "/token",
      response_types_supported: ["code"],
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [QUERY_SCOPE],
    };
  }

  @Get("authorize")
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  authorize(
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): void {
    const { clientId } = this.config.require();
    if (query.client_id !== clientId) {
      return oauthFailure(res, new InvalidClientError("Unknown client"));
    }
    if (query.redirect_uri !== CLAUDE_REDIRECT) {
      return oauthFailure(
        res,
        new InvalidRequestError("Unregistered redirect URI"),
      );
    }
    try {
      const parsed = authorization.safeParse(query);
      if (!parsed.success)
        throw new InvalidRequestError(
          "A valid S256 authorization request is required",
        );
      const { browserSecret, googleUrl } = this.oauth.start(parsed.data);
      this.setBrowserCookie(res, browserSecret);
      res.redirect(googleUrl);
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error;
      const callback = new URL(CLAUDE_REDIRECT);
      callback.searchParams.set("error", error.errorCode);
      const state = clientState.safeParse(query.state);
      if (state.success && state.data)
        callback.searchParams.set("state", state.data);
      res.redirect(callback.href);
    }
  }

  @Get(GOOGLE_CALLBACK_PATH)
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  async finishGoogle(
    @Query() query: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    this.config.require();
    const parsed = googleCallback.safeParse(query);
    if (!parsed.success) {
      return oauthFailure(
        res,
        new InvalidRequestError("Invalid Google callback"),
      );
    }
    const secret = browserCookie(req);
    const result = await this.oauth.finishGoogle(
      parsed.data.state,
      secret,
      parsed.data.code,
    );
    if (result.kind === "redirect") {
      res
        .clearCookie(BROWSER_COOKIE, BROWSER_COOKIE_OPTIONS)
        .redirect(result.url);
      return;
    }
    this.setBrowserCookie(res, secret);
    res.set(
      "Content-Security-Policy",
      "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.type("html").send(consentPage(result.state));
  }

  @Post(CONSENT_PATH)
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  finishConsent(
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): void {
    this.config.require();
    const parsed = consentInput.safeParse(body);
    if (!req.is("application/x-www-form-urlencoded") || !parsed.success) {
      return oauthFailure(
        res,
        new InvalidRequestError("Invalid consent response"),
      );
    }
    const callback = this.oauth.finishConsent(
      parsed.data.state,
      browserCookie(req),
      parsed.data.decision === "approve",
    );
    res
      .clearCookie(BROWSER_COOKIE, BROWSER_COOKIE_OPTIONS)
      .redirect(303, callback);
  }

  @Post("token")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @Header("Pragma", "no-cache")
  token(
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): void {
    this.config.require();
    if (!req.is("application/x-www-form-urlencoded")) {
      return oauthFailure(
        res,
        new InvalidRequestError("A form-encoded token request is required"),
      );
    }
    if (req.headers.authorization) {
      return oauthFailure(
        res,
        new InvalidClientError("Public client authentication is required"),
      );
    }
    const grant = z.object({ grant_type: z.string() }).safeParse(body);
    if (grant.success && grant.data.grant_type !== "authorization_code") {
      return oauthFailure(
        res,
        new UnsupportedGrantTypeError("Only authorization_code is supported"),
      );
    }
    const parsed = tokenInput.safeParse(body);
    if (!parsed.success) {
      return oauthFailure(
        res,
        new InvalidRequestError("Invalid authorization code request"),
      );
    }
    try {
      res.json(this.oauth.exchange(parsed.data));
    } catch (error) {
      oauthFailure(res, error);
    }
  }

  private setBrowserCookie(res: Response, secret: string): void {
    res.cookie(BROWSER_COOKIE, secret, {
      ...BROWSER_COOKIE_OPTIONS,
      maxAge: BROWSER_STATE_TTL_MS,
    });
  }
}
