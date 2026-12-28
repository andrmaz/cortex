import { Injectable } from "@nestjs/common";
import type { PolicyDecision } from "@cortex/shared/policy";
import type { AuthenticatedUser } from "../auth/auth.types";
import { PolicyRuntimeService } from "../policy/policy-runtime.service";
import { ContextBundleService, type Citation } from "./context-bundle.service";
import { IdentityService, type ResolvedScope } from "./identity.service";
import { QueryLogService } from "./query-log.service";

export interface MCPResponse {
  scope: ResolvedScope;
  context: string[];
  citations: readonly Citation[];
  policy: PolicyDecision;
  answer: string;
}

@Injectable()
export class McpQueryService {
  constructor(
    private readonly identityService: IdentityService,
    private readonly policies: PolicyRuntimeService,
    private readonly bundles: ContextBundleService,
    private readonly queryLog: QueryLogService,
  ) {}

  async query(query: string, user: AuthenticatedUser): Promise<MCPResponse> {
    const startedAt = performance.now();
    const { id: userId, organizationId } = user;

    const scope = await this.identityService.resolveScope(
      userId,
      organizationId,
    );

    const evaluation = await this.policies.evaluate(scope, query);
    const chunks =
      evaluation.decision.decision === "deny" ? [] : evaluation.chunks;
    const bundle = this.bundles.assemble(chunks);
    const answer =
      evaluation.decision.decision === "deny"
        ? (evaluation.decision.reason ?? "Request denied.")
        : this.bundles.composeAnswer(bundle);

    // Audit before responding so no completed query goes unrecorded.
    await this.queryLog.record({
      userId,
      scope,
      query,
      decision: evaluation.decision,
      bundle,
      latencyMs: performance.now() - startedAt,
    });

    return {
      scope,
      context: bundle.chunks.map((chunk) => chunk.content),
      citations: bundle.citations,
      policy: evaluation.decision,
      answer,
    };
  }
}
