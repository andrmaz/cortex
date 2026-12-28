import {
  All,
  Controller,
  HttpStatus,
  Logger,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Response } from "express";
import { z } from "zod";
import type { RequestWithJwtUser } from "./mcp.controller";
import { McpQueryService } from "./mcp-query.service";
import { MCP_HTTP_PATH, QUERY_SCOPE } from "./oauth/mcp-oauth.config";
import { McpOAuthGuard } from "./oauth/mcp-oauth.guard";

@Controller(MCP_HTTP_PATH)
@UseGuards(McpOAuthGuard)
export class McpHttpController {
  private readonly logger = new Logger(McpHttpController.name);

  constructor(private readonly queries: McpQueryService) {}

  @All()
  async handle(
    @Req() req: RequestWithJwtUser,
    @Res() res: Response,
  ): Promise<void> {
    // The per-request transport has no standalone stream or session to close.
    if (req.method !== "POST") {
      res.set("Allow", "POST").status(HttpStatus.METHOD_NOT_ALLOWED).end();
      return;
    }

    const server = new McpServer({ name: "Cortex", version: "1.0.0" });
    server.registerTool(
      QUERY_SCOPE,
      {
        title: "Query Cortex",
        description:
          "Search Cortex and return a Context Bundle with citations under your Organization’s Policy.",
        inputSchema: z.strictObject({ query: z.string().trim().min(1) }),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ query }) => {
        try {
          const { answer, context, citations, policy } =
            await this.queries.query(query, req.user);
          const result = {
            answer,
            context,
            citations,
            decision: policy.decision,
          };
          return {
            content: [{ type: "text", text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch {
          this.logger.error(
            "Cortex query failed before a result could be returned",
          );
          return {
            isError: true,
            content: [
              { type: "text", text: "Cortex could not complete the query." },
            ],
          };
        }
      },
    );

    const transport = new StreamableHTTPServerTransport({
      // The SDK validates the MCP lifecycle messages without keeping a session.
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } finally {
      await server.close();
    }
  }
}
