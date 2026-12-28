import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../auth/auth.types";
import { CLAUDE_REDIRECT, McpOAuthConfig } from "./mcp-oauth.config";
import { McpOAuthService } from "./mcp-oauth.service";

@Injectable()
export class McpOAuthGuard implements CanActivate {
  constructor(
    private readonly config: McpOAuthConfig,
    private readonly oauth: McpOAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { origin, resourceMetadata } = this.config.require();
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: AuthenticatedUser }>();
    const res = http.getResponse<Response>();
    res.set("Cache-Control", "no-store");

    checkOrigin(req.headers.origin, origin);

    const token = /^Bearer ([^\s,]+)$/i.exec(
      req.headers.authorization ?? "",
    )?.[1];
    try {
      if (!token) throw new UnauthorizedException();
      req.user = await this.oauth.authenticate(token);
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
      const invalid =
        req.headers.authorization === undefined
          ? ""
          : ', error="invalid_token"';
      res.set(
        "WWW-Authenticate",
        `Bearer resource_metadata="${resourceMetadata}"${invalid}`,
      );
      throw error;
    }
    return true;
  }
}

function checkOrigin(requestOrigin: string | undefined, origin: string): void {
  if (
    requestOrigin &&
    requestOrigin !== origin &&
    requestOrigin !== new URL(CLAUDE_REDIRECT).origin
  ) {
    throw new ForbiddenException();
  }
}
