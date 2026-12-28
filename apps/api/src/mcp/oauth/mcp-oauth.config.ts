import { Injectable, NotFoundException } from "@nestjs/common";
import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import invariant from "invariant";

export const CLAUDE_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
export const QUERY_SCOPE = "query_context";
export const MCP_HTTP_PATH = "/mcp/http";
export const GOOGLE_CALLBACK_PATH = "/mcp/oauth/google/callback";
export const CONSENT_PATH = "/mcp/oauth/consent";
export const BROWSER_STATE_TTL_MS = 5 * 60_000;

interface ConnectorConfig {
  origin: string;
  resource: string;
  resourceMetadata: string;
  clientId: string;
  tokenSecret: string;
  googleClientId: string;
  googleClientSecret: string;
  googleCallback: string;
}

@Injectable()
export class McpOAuthConfig {
  private readonly config = this.read();

  require(): ConnectorConfig {
    if (!this.config) throw new NotFoundException();
    return this.config;
  }

  private read(): ConnectorConfig | undefined {
    const publicUrl = process.env["CORTEX_MCP_PUBLIC_URL"];
    if (!publicUrl) return;

    const url = new URL(publicUrl);
    invariant(
      url.protocol === "https:" && url.href === url.origin + "/",
      "CORTEX_MCP_PUBLIC_URL must be an HTTPS origin",
    );
    const clientId = process.env["CORTEX_MCP_CLAUDE_CLIENT_ID"];
    invariant(
      clientId,
      "CORTEX_MCP_CLAUDE_CLIENT_ID is required for MCP OAuth",
    );
    const tokenSecret = process.env["CORTEX_MCP_TOKEN_SECRET"];
    invariant(
      tokenSecret &&
        Buffer.byteLength(tokenSecret) >= 32 &&
        tokenSecret !== process.env["JWT_SECRET"],
      "CORTEX_MCP_TOKEN_SECRET must be separate from JWT_SECRET and at least 32 bytes",
    );
    const googleClientId = process.env["GOOGLE_CLIENT_ID"];
    const googleClientSecret = process.env["GOOGLE_CLIENT_SECRET"];
    invariant(
      googleClientId && googleClientSecret,
      "Google OAuth credentials are required for MCP OAuth",
    );

    const resource = new URL(MCP_HTTP_PATH, url);
    return {
      origin: url.origin,
      resource: resource.href,
      resourceMetadata: getOAuthProtectedResourceMetadataUrl(resource),
      clientId,
      tokenSecret,
      googleClientId,
      googleClientSecret,
      googleCallback: new URL(GOOGLE_CALLBACK_PATH, url).href,
    };
  }
}
