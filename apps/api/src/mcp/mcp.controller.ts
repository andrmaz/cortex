import {
  BadRequestException,
  Controller,
  Post,
  Body,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { PolicyDecision } from "@cortex/shared/policy";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "../auth/auth.types";
import { McpQueryService, type MCPResponse } from "./mcp-query.service";

interface MCPQueryBody {
  query: string;
}

export interface RequestWithJwtUser extends Request {
  user: AuthenticatedUser;
  policyDecision?: PolicyDecision;
}

@Controller("mcp")
export class MCPController {
  constructor(private readonly queries: McpQueryService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async handleMCP(
    @Body() body: MCPQueryBody,
    @Req() req: RequestWithJwtUser,
  ): Promise<MCPResponse> {
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (query.length === 0) {
      throw new BadRequestException("query must be a non-empty string");
    }
    const result = await this.queries.query(query, req.user);
    req.policyDecision = result.policy;
    return result;
  }
}
