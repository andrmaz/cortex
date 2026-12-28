import { Module } from "@nestjs/common";
import { MCPController } from "./mcp.controller";
import { McpHttpController } from "./mcp-http.controller";
import { McpQueryService } from "./mcp-query.service";
import { IdentityService } from "./identity.service";
import { ContextBundleService } from "./context-bundle.service";
import { QueryLogService } from "./query-log.service";
import { AuthModule } from "../auth/auth.module";
import { PolicyModule } from "../policy/policy.module";
import { PrismaModule } from "../prisma/prisma.module";
import { McpOAuthController } from "./oauth/mcp-oauth.controller";
import { McpOAuthConfig } from "./oauth/mcp-oauth.config";
import { McpOAuthGuard } from "./oauth/mcp-oauth.guard";
import { McpOAuthService } from "./oauth/mcp-oauth.service";
import { McpGoogleService } from "./oauth/mcp-google.service";

@Module({
  imports: [AuthModule, PrismaModule, PolicyModule],
  controllers: [MCPController, McpHttpController, McpOAuthController],
  providers: [
    IdentityService,
    ContextBundleService,
    QueryLogService,
    McpQueryService,
    McpOAuthConfig,
    McpOAuthGuard,
    McpOAuthService,
    McpGoogleService,
  ],
})
export class MCPModule {}
