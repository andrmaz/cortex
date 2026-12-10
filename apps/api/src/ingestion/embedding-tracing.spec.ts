import { once } from "node:events";
import { createServer } from "node:http";
import { gunzipSync } from "node:zlib";
import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmbeddingTracing } from "./embedding-tracing";
import { EmbeddingModule } from "./embedding.module";
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from "./embedding.provider";

type OtlpSpan = {
  name: string;
  spanId: string;
  traceId: string;
  parentSpanId?: string;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  status?: { code?: number; message?: string };
  attributes: Array<{ key: string; value: { stringValue?: string } }>;
};

function attributes(span: OtlpSpan) {
  return Object.fromEntries(
    span.attributes.map(({ key, value }) => [key, value.stringValue]),
  );
}

describe("Langfuse embedding traces", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("does not create an exporter for missing or insecure configuration", () => {
    const warn = vi
      .spyOn(Logger.prototype, "warn")
      .mockImplementation(() => {});
    expect(createEmbeddingTracing({})).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();

    const keys = {
      LANGFUSE_PUBLIC_KEY: "synthetic-public-key",
      LANGFUSE_SECRET_KEY: "synthetic-secret-key",
    };
    expect(createEmbeddingTracing(keys)).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("set LANGFUSE_PUBLIC_KEY"),
    );
    expect(
      createEmbeddingTracing({
        ...keys,
        LANGFUSE_BASE_URL: "http://tracing.example.test",
      }),
    ).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("must be an HTTPS base URL"),
    );
  });

  it("flushes nested, payload-free success and error traces to the configured endpoint", async () => {
    const exports: Array<{ path?: string; version?: string; body: string }> =
      [];
    const receiver = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const raw = Buffer.concat(chunks);
      exports.push({
        path: request.url,
        version: request.headers["x-langfuse-ingestion-version"]?.toString(),
        body:
          request.headers["content-encoding"] === "gzip"
            ? gunzipSync(raw).toString()
            : raw.toString(),
      });
      response.writeHead(200, { "Content-Type": "application/json" }).end("{}");
    });
    receiver.listen(0, "127.0.0.1");
    try {
      await once(receiver, "listening");
      const address = receiver.address();
      if (!address || typeof address === "string") {
        throw new Error("Expected the OTLP receiver to have a TCP address");
      }

      vi.stubEnv("EMBEDDING_PROVIDER", "openai");
      vi.stubEnv("OPENAI_API_KEY", "synthetic-openai-key");
      vi.stubEnv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small");
      vi.stubEnv("LANGFUSE_BASE_URL", `http://127.0.0.1:${address.port}/`);
      vi.stubEnv("LANGFUSE_PUBLIC_KEY", "synthetic-public-key");
      vi.stubEnv("LANGFUSE_SECRET_KEY", "synthetic-secret-key");

      const text = "private-document-or-query";
      const errorText = "provider_echoed_private_text";
      const vectorValue = 0.987654321;
      const vector = new Array<number>(1536).fill(vectorValue);
      const openaiFetch = vi.fn<typeof fetch>(async (_, request) => {
        const { input } = JSON.parse(String(request?.body)) as {
          input: string[];
        };
        return Response.json({
          data: input.map((_, index) => ({ index, embedding: vector })),
          usage: { prompt_tokens: input.length * 2 },
        });
      });
      vi.stubGlobal("fetch", openaiFetch);

      const module = await Test.createTestingModule({
        imports: [EmbeddingModule],
      }).compile();
      try {
        const provider = module.get<EmbeddingProvider>(EMBEDDING_PROVIDER);
        await expect(provider.embedMany([])).resolves.toEqual([]);
        expect(openaiFetch).not.toHaveBeenCalled();

        const vectors = await provider.embedMany(
          new Array<string>(257).fill(text),
        );
        expect(vectors).toHaveLength(257);
        expect(vectors[0]).toEqual(vector);

        openaiFetch.mockResolvedValueOnce(
          Response.json({ error: { code: errorText } }, { status: 429 }),
        );
        await expect(provider.embedMany([text])).rejects.toThrow(
          `Embedding provider error 429 (${errorText})`,
        );
      } finally {
        await module.close();
      }

      expect(exports.length).toBeGreaterThan(0);
      const spans = exports.flatMap(({ path, version, body }) => {
        expect(path).toBe("/api/public/otel/v1/traces");
        expect(version).toBe("4");
        for (const privateValue of [
          text,
          errorText,
          String(vectorValue),
          "synthetic-openai-key",
          "synthetic-secret-key",
        ]) {
          expect(body).not.toContain(privateValue);
        }
        const payload = JSON.parse(body) as {
          resourceSpans: Array<{ scopeSpans: Array<{ spans: OtlpSpan[] }> }>;
        };
        return payload.resourceSpans.flatMap(({ scopeSpans }) =>
          scopeSpans.flatMap(({ spans }) => spans),
        );
      });

      expect(spans).toHaveLength(5);
      const root = spans.find(
        (span) => span.name === "embed-texts" && !span.status?.code,
      );
      expect(root).toBeDefined();
      const successBatches = spans.filter(
        (span) => span.parentSpanId === root?.spanId,
      );
      expect(successBatches).toHaveLength(2);
      for (const batch of successBatches) {
        expect(batch.traceId).toBe(root?.traceId);
        expect(batch.name).toBe("embed-openai-batch");
        expect(attributes(batch)).toMatchObject({
          "langfuse.observation.type": "embedding",
          "langfuse.observation.model.name": "text-embedding-3-small",
        });
        expect(BigInt(batch.endTimeUnixNano)).toBeGreaterThan(
          BigInt(batch.startTimeUnixNano),
        );
      }
      expect(
        successBatches
          .map(
            (batch) => attributes(batch)["langfuse.observation.usage_details"],
          )
          .sort(),
      ).toEqual(['{"input":2}', '{"input":512}']);

      const failures = spans.filter((span) => span.status?.code === 2);
      expect(failures).toHaveLength(2);
      const failureBatch = failures.find(
        (span) => span.name === "embed-openai-batch",
      );
      expect(failureBatch?.parentSpanId).toBe(
        failures.find((span) => span.name === "embed-texts")?.spanId,
      );
      expect(failureBatch && attributes(failureBatch)).toMatchObject({
        "langfuse.observation.level": "ERROR",
        "langfuse.observation.metadata.httpStatus": "429",
      });
    } finally {
      if (receiver.listening) {
        await new Promise<void>((resolve, reject) => {
          receiver.close((error) => (error ? reject(error) : resolve()));
        });
      }
    }
  });
});
