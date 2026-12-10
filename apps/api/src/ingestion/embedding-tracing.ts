import { LangfuseSpanProcessor } from "@langfuse/otel";
import { LangfuseEmbedding, LangfuseSpan } from "@langfuse/tracing";
import { Logger } from "@nestjs/common";
import { ROOT_CONTEXT, SpanStatusCode, trace } from "@opentelemetry/api";
import { BasicTracerProvider } from "@opentelemetry/sdk-trace-base";

const logger = new Logger("EmbeddingTracing");

export class EmbeddingTracing {
  private readonly tracer;

  constructor(private readonly provider: BasicTracerProvider) {
    this.tracer = provider.getTracer("cortex-embeddings");
  }

  startRun(inputCount: number, batchCount: number): LangfuseSpan {
    return new LangfuseSpan({
      otelSpan: this.tracer.startSpan("embed-texts", {}, ROOT_CONTEXT),
      attributes: { input: { inputCount, batchCount } },
    });
  }

  startBatch(
    parent: LangfuseSpan,
    model: string,
    inputCount: number,
  ): LangfuseEmbedding {
    return new LangfuseEmbedding({
      otelSpan: this.tracer.startSpan(
        "embed-openai-batch",
        {},
        trace.setSpan(ROOT_CONTEXT, parent.otelSpan),
      ),
      attributes: { model, input: { inputCount } },
    });
  }

  async shutdown(): Promise<void> {
    try {
      await this.provider.shutdown();
    } catch {
      logger.warn("Failed to flush Langfuse embedding traces during shutdown");
    }
  }
}

export function createEmbeddingTracing(
  env: NodeJS.ProcessEnv,
): EmbeddingTracing | undefined {
  const publicKey = env["LANGFUSE_PUBLIC_KEY"]?.trim();
  const secretKey = env["LANGFUSE_SECRET_KEY"]?.trim();
  const baseUrl = env["LANGFUSE_BASE_URL"]?.trim();
  if (!publicKey && !secretKey && !baseUrl) return undefined;

  if (!publicKey || !secretKey || !baseUrl) {
    logger.warn(
      "Langfuse tracing disabled: set LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, and LANGFUSE_BASE_URL together",
    );
    return undefined;
  }

  const url = URL.parse(baseUrl);
  const isLoopbackHttp =
    url?.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    !url ||
    (url.protocol !== "https:" && !isLoopbackHttp) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    logger.warn(
      "Langfuse tracing disabled: LANGFUSE_BASE_URL must be an HTTPS base URL (HTTP is allowed on loopback only)",
    );
    return undefined;
  }

  // Do not register globally: HTTP, DB and framework spans must not reach Langfuse.
  return new EmbeddingTracing(
    new BasicTracerProvider({
      spanProcessors: [
        new LangfuseSpanProcessor({
          publicKey,
          secretKey,
          baseUrl: url.href.replace(/\/+$/, ""),
          mediaUploadEnabled: false,
          shouldExportSpan: ({ otelSpan }) =>
            otelSpan.instrumentationScope.name === "cortex-embeddings",
        }),
      ],
    }),
  );
}

export async function finishEmbeddingObservation<T>(
  observation: LangfuseSpan | LangfuseEmbedding | undefined,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    // Provider exceptions can contain payloads; export only a fixed status.
    observation?.otelSpan.setStatus({ code: SpanStatusCode.ERROR });
    observation?.update({
      level: "ERROR",
      statusMessage: "OpenAI embedding failed",
    });
    throw error;
  } finally {
    observation?.end();
  }
}
