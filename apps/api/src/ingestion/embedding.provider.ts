import { createHash } from "node:crypto";
import type { LangfuseEmbedding } from "@langfuse/tracing";
import type { OnApplicationShutdown } from "@nestjs/common";
import {
  createEmbeddingTracing,
  finishEmbeddingObservation,
  type EmbeddingTracing,
} from "./embedding-tracing";

/** OpenAI text-embedding-3-small default width; used for pgvector column size. */
const EMBEDDING_DIMENSIONS = 1_536;

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_INPUTS_PER_REQUEST = 256;
/** Conservative: real tokenizers average ~4 chars/token; OpenAI caps requests at 300k tokens. */
const CHARS_PER_TOKEN_ESTIMATE = 3;
const MAX_ESTIMATED_TOKENS_PER_REQUEST = 200_000;

/** Extracts only a short machine-readable code; never the raw body, which may echo document content. */
async function readProviderErrorCode(
  response: Response,
): Promise<string | undefined> {
  try {
    const payload = (await response.json()) as {
      error?: { code?: unknown; type?: unknown };
    };
    const code = payload.error?.code ?? payload.error?.type;
    return typeof code === "string" && /^[\w.-]{1,64}$/.test(code)
      ? code
      : undefined;
  } catch {
    return undefined;
  }
}

async function requestEmbeddingBatch(
  fetchImpl: typeof fetch,
  apiKey: string,
  model: string,
  texts: readonly string[],
): Promise<Response> {
  try {
    return await fetchImpl("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: texts,
        // text-embedding-3* defaults exceed the database vector width.
        ...(model.startsWith("text-embedding-3")
          ? { dimensions: EMBEDDING_DIMENSIONS }
          : {}),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new EmbeddingProviderError(
      `Embedding request failed: ${error instanceof Error ? error.name : "unknown error"}`,
      { cause: error },
    );
  }
}

export const EMBEDDING_PROVIDER = Symbol("EMBEDDING_PROVIDER");

export interface EmbeddingProvider {
  embedMany(texts: readonly string[]): Promise<number[][]>;
}

/** Actionable failure from the configured embedding provider. */
export class EmbeddingProviderError extends Error {
  override readonly name = "EmbeddingProviderError";

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

/**
 * Deterministic local embeddings for tests and local MVP without an API key.
 * Not suitable for production retrieval quality.
 */
export class DeterministicEmbeddingProvider implements EmbeddingProvider {
  embedMany(texts: readonly string[]): Promise<number[][]> {
    return Promise.resolve(texts.map((text) => hashEmbedding(text)));
  }
}

/**
 * OpenAI embeddings via the HTTP API. Requires `OPENAI_API_KEY`.
 */
export class OpenAIEmbeddingProvider
  implements EmbeddingProvider, OnApplicationShutdown
{
  constructor(
    private readonly apiKey: string,
    private readonly model: string = "text-embedding-3-small",
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly tracing?: EmbeddingTracing,
  ) {}

  async embedMany(texts: readonly string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const batches = batchTexts(texts);
    const span = this.tracing?.startRun(texts.length, batches.length);
    return finishEmbeddingObservation(span, async () => {
      const vectors: number[][] = [];
      for (const batch of batches) {
        const observation = span
          ? this.tracing?.startBatch(span, this.model, batch.length)
          : undefined;
        const embeddings = await finishEmbeddingObservation(observation, () =>
          this.embedBatch(batch, observation),
        );
        vectors.push(...embeddings);
      }
      span?.update({ output: { vectorCount: vectors.length } });
      return vectors;
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.tracing?.shutdown();
  }

  private async embedBatch(
    texts: readonly string[],
    observation?: LangfuseEmbedding,
  ): Promise<number[][]> {
    const response = await requestEmbeddingBatch(
      this.fetchImpl,
      this.apiKey,
      this.model,
      texts,
    );
    if (!response.ok) {
      observation?.update({ metadata: { httpStatus: response.status } });
      const code = await readProviderErrorCode(response);
      throw new EmbeddingProviderError(
        `Embedding provider error ${response.status}${code ? ` (${code})` : ""}`,
      );
    }

    const payload = (await response.json()) as {
      data?: Array<{ embedding?: number[]; index?: number }>;
      usage?: { prompt_tokens?: unknown };
    };
    const inputTokens = payload.usage?.prompt_tokens;
    if (
      typeof inputTokens === "number" &&
      Number.isSafeInteger(inputTokens) &&
      inputTokens >= 0
    ) {
      observation?.update({ usageDetails: { input: inputTokens } });
    }
    const rows = payload.data;
    if (!Array.isArray(rows) || rows.length !== texts.length) {
      throw new EmbeddingProviderError(
        "Embedding provider returned an unexpected payload shape",
      );
    }

    const vectors = [...rows]
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((row) => {
        const embedding = row.embedding;
        if (
          !Array.isArray(embedding) ||
          embedding.length !== EMBEDDING_DIMENSIONS
        ) {
          throw new EmbeddingProviderError(
            `Embedding provider returned a vector of length ${embedding?.length ?? 0}, expected ${EMBEDDING_DIMENSIONS}`,
          );
        }
        return embedding;
      });
    observation?.update({ output: { vectorCount: vectors.length } });
    return vectors;
  }
}

/** Splits inputs into order-preserving batches within OpenAI request limits. */
function batchTexts(texts: readonly string[]): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let currentTokens = 0;
  for (const text of texts) {
    const tokens = Math.ceil(text.length / CHARS_PER_TOKEN_ESTIMATE);
    if (
      current.length > 0 &&
      (current.length >= MAX_INPUTS_PER_REQUEST ||
        currentTokens + tokens > MAX_ESTIMATED_TOKENS_PER_REQUEST)
    ) {
      batches.push(current);
      current = [];
      currentTokens = 0;
    }
    current.push(text);
    currentTokens += tokens;
  }
  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}
export function createEmbeddingProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): EmbeddingProvider {
  const provider = (env["EMBEDDING_PROVIDER"] ?? "deterministic").toLowerCase();
  switch (provider) {
    case "deterministic":
      return new DeterministicEmbeddingProvider();
    case "openai": {
      const apiKey = env["OPENAI_API_KEY"];
      if (!apiKey) {
        throw new Error(
          "EMBEDDING_PROVIDER=openai requires OPENAI_API_KEY to be set",
        );
      }
      return new OpenAIEmbeddingProvider(
        apiKey,
        env["OPENAI_EMBEDDING_MODEL"] ?? "text-embedding-3-small",
        fetch,
        createEmbeddingTracing(env),
      );
    }
    default:
      throw new Error(`Unknown EMBEDDING_PROVIDER: ${provider}`);
  }
}

function hashEmbedding(text: string): number[] {
  const digest = createHash("sha256").update(text).digest();
  const values = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    const byte = digest[i % digest.length] ?? 0;
    values[i] = (byte / 255) * 2 - 1;
  }
  return values;
}
