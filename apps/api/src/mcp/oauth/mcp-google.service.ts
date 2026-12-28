import { Injectable, UnauthorizedException } from "@nestjs/common";
import { OAuth2Client } from "google-auth-library";
import type { GoogleIdentity } from "../../auth/auth.types";
import { McpOAuthConfig } from "./mcp-oauth.config";

@Injectable()
export class McpGoogleService {
  constructor(private readonly config: McpOAuthConfig) {}

  authorize(state: string, nonce: string): string {
    return this.client().generateAuthUrl({
      scope: ["openid", "email"],
      state,
      nonce,
      prompt: "select_account",
    });
  }

  async verifyIdentity(code: string, nonce: string): Promise<GoogleIdentity> {
    const client = this.client();
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) throw new UnauthorizedException();

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: this.config.require().googleClientId,
    });
    const claims = ticket.getPayload();
    if (
      !claims?.sub ||
      !claims.email ||
      claims.email_verified !== true ||
      !claims.hd ||
      claims.nonce !== nonce
    ) {
      throw new UnauthorizedException();
    }

    return {
      googleSub: claims.sub,
      email: claims.email,
      hostedDomain: claims.hd,
    };
  }

  private client(): OAuth2Client {
    const { googleClientId, googleClientSecret, googleCallback } =
      this.config.require();
    return new OAuth2Client(googleClientId, googleClientSecret, googleCallback);
  }
}
