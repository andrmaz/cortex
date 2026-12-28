import { createHash } from "node:crypto";
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  vi,
} from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  LoginTicket,
  OAuth2Client,
  type TokenPayload,
} from "google-auth-library";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import request from "supertest";
import * as jwt from "jsonwebtoken";
import { getOrgContext } from "db";
import { MCPModule } from "./mcp.module";
import { AuthModule } from "../auth/auth.module";
import { GoogleStrategy } from "../auth/strategies/google.strategy";
import { OrgContextInterceptor } from "../common/org-context.interceptor";
import { PrismaService } from "../prisma/prisma.service";
import { SourceService } from "../admin/sources/source.service";
import { DocumentIngestionService } from "../ingestion/document-ingestion.service";
import { IngestionQueueService } from "../ingestion/ingestion-queue.service";
import {
  DeterministicEmbeddingProvider,
  EMBEDDING_PROVIDER,
} from "../ingestion/embedding.provider";

const SECRET = "test-secret-for-mcp-e2e";
const MCP_SECRET = "separate-test-secret-for-mcp-e2e-jwt";
const PUBLIC_URL = "https://cortex.example.test";
const RESOURCE = PUBLIC_URL + "/mcp/http";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const CLIENT_ID = "claude-pilot";
const VERIFIER = "pocP8aFeLtasWz47TFlzpz_4LuDaPsohsbTzln46Z-E";
const USER = {
  id: "u",
  email: "member@a.example.test",
  googleSub: "google-subject",
  organizationId: "org_a",
  role: "member",
};

interface DocRow {
  id: string;
  sourceId: string;
  organizationId: string;
  content: string;
  metadata: { fileName: string };
  ingestionStatus: string;
  ingestionError: string | null;
}
interface ChunkRow {
  id: string;
  documentId: string;
  organizationId: string;
  content: string;
  embedding?: number[];
}

function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
    na += (a[i] ?? 0) ** 2;
    nb += (b[i] ?? 0) ** 2;
  }
  return dot / Math.sqrt(na * nb);
}

function makeFakePrisma() {
  const docs: DocRow[] = [];
  const chunks: ChunkRow[] = [];
  let seq = 0;
  const prisma = {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    user: {
      findUnique: vi.fn(
        async ({ where }: { where: { id?: string; googleSub?: string } }) => {
          if (where.googleSub === USER.googleSub) return USER;
          const scope = getOrgContext();
          if (
            where.id === USER.id &&
            scope &&
            "organizationId" in scope &&
            scope.organizationId === USER.organizationId
          )
            return USER;
          return null;
        },
      ),
    },
    userDepartment: {
      findFirst: vi
        .fn()
        .mockImplementation(
          async ({
            where,
          }: {
            where: { userId: string; department: { organizationId: string } };
          }) => ({
            id: "user-department",
            userId: where.userId,
            departmentId: `dept-${where.department.organizationId}`,
            isPrimary: true,
          }),
        ),
    },
    queryLog: { create: vi.fn().mockResolvedValue({}) },
    policy: {
      findFirst: vi
        .fn()
        .mockImplementation(
          async ({
            where,
          }: {
            where: { organizationId: string; departmentId: string };
          }) => ({
            id: `policy-${where.organizationId}`,
            version: 1,
            rulesJson: {
              schemaVersion: 1,
              allowedSourceIds: [
                where.organizationId === "org_a" ? "src-a" : "src-b",
              ],
              rules: [
                {
                  id: "restrict-payroll",
                  when: { queryContains: "salary" },
                  effect: "deny",
                  reasonCode: "PAYROLL_RESTRICTED",
                  reason: "Payroll queries are restricted.",
                },
                {
                  id: "mask-codename",
                  when: { chunkContentContains: "QUARTZ" },
                  effect: "redact",
                  replacement: "[REDACTED]",
                },
              ],
            },
          }),
        ),
    },
    source: {
      findUnique: vi.fn().mockImplementation(async ({ where }) => ({
        id: where.id,
        organizationId: where.id === "src-a" ? "org_a" : "org_b",
        name: "Handbook",
        type: "upload",
      })),
    },
    document: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async ({ data }) => {
        const row = { id: `doc-${++seq}`, ...data } as DocRow;
        docs.push(row);
        return row;
      }),
      findUnique: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          docs.find((d) => d.id === where.id),
        ),
      update: vi.fn().mockImplementation(async ({ where, data }) => {
        const doc = docs.find((d) => d.id === where.id)!;
        Object.assign(doc, data);
        return doc;
      }),
    },
    chunk: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockImplementation(async ({ data }) => {
        for (const row of data) {
          chunks.push({ ...row, id: `chunk-${++seq}` });
        }
        return { count: data.length };
      }),
      findMany: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          chunks.filter((c) => c.documentId === where?.documentId),
        ),
    },
    writeChunkEmbeddings: vi.fn().mockImplementation(async (rows) => {
      for (const r of rows) {
        const chunk = chunks.find((c) => c.id === r.chunkId);
        if (chunk && chunk.organizationId === r.organizationId) {
          chunk.embedding = r.embedding;
        }
      }
    }),
    searchChunksBySimilarity: vi
      .fn()
      .mockImplementation(
        async (p: {
          organizationId: string;
          embedding: number[];
          limit: number;
          allowedSourceIds?: readonly string[];
        }) => {
          expect(getOrgContext()).toEqual({ organizationId: p.organizationId });
          return chunks
            .filter(
              (c) =>
                c.organizationId === p.organizationId &&
                c.embedding &&
                docs.some(
                  (doc) =>
                    doc.id === c.documentId &&
                    (p.allowedSourceIds === undefined ||
                      p.allowedSourceIds.includes(doc.sourceId)),
                ),
            )
            .map((c) => {
              const doc = docs.find((d) => d.id === c.documentId)!;
              return {
                chunkId: c.id,
                content: c.content,
                documentId: c.documentId,
                sourceId: doc.sourceId,
                documentMetadata: doc.metadata,
                score: cosine(c.embedding!, p.embedding),
              };
            })
            .sort((a, b) => b.score - a.score)
            .slice(0, p.limit);
        },
      ),
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  return {
    prisma,
    resetUploads() {
      docs.length = 0;
      chunks.length = 0;
    },
  };
}

class MockGoogleStrategy {
  name = "google";
}

const token = (organizationId: string) =>
  jwt.sign(
    { sub: "u", email: "u@x.com", organizationId, role: "member" },
    SECRET,
    {
      expiresIn: "1h",
    },
  );

describe("MCP end-to-end: upload → index → query → cited response", () => {
  let app: INestApplication;
  let sources: SourceService;
  let ingestion: DocumentIngestionService;
  const { prisma, resetUploads } = makeFakePrisma();

  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", SECRET);
    vi.stubEnv("CORTEX_MCP_PUBLIC_URL", PUBLIC_URL);
    vi.stubEnv("CORTEX_MCP_CLAUDE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("CORTEX_MCP_TOKEN_SECRET", MCP_SECRET);
    vi.stubEnv(
      "GOOGLE_CLIENT_ID",
      "test-google-client.apps.googleusercontent.com",
    );
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-google-secret");
    vi.stubEnv(
      "GOOGLE_WORKSPACE_ORGANIZATIONS",
      "a.example.test=org_a,b.example.test=org_b",
    );
    const moduleRef = await Test.createTestingModule({
      imports: [MCPModule, AuthModule],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: OrgContextInterceptor },
        SourceService,
        DocumentIngestionService,
        {
          provide: EMBEDDING_PROVIDER,
          useClass: DeterministicEmbeddingProvider,
        },
        {
          provide: IngestionQueueService,
          useValue: { enqueueDocument: vi.fn().mockResolvedValue("job") },
        },
      ],
    })
      .overrideProvider(GoogleStrategy)
      .useClass(MockGoogleStrategy)
      .overrideProvider(EMBEDDING_PROVIDER)
      .useClass(DeterministicEmbeddingProvider)
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, "127.0.0.1");
    sources = moduleRef.get(SourceService);
    ingestion = moduleRef.get(DocumentIngestionService);
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  async function upload(
    org: string,
    source: string,
    text: string,
    fileName = "handbook.txt",
  ) {
    const { document } = await sources.uploadDocument(org, source, {
      originalname: fileName,
      mimetype: "text/plain",
      size: text.length,
      buffer: Buffer.from(text),
    });
    await ingestion.process({
      organizationId: org,
      sourceId: source,
      documentId: document.id,
      fileName,
      mimeType: "text/plain",
    });
    return document.id;
  }

  let docA: string;

  beforeEach(async () => {
    resetUploads();
    prisma.queryLog.create.mockClear();
    prisma.searchChunksBySimilarity.mockClear();
    docA = await upload("org_a", "src-a", "Org A uses modular monolith.");
    await upload("org_b", "src-b", "Org B secret roadmap.");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a cited response grounded only in the caller's org", async () => {
    const res = await request(app.getHttpServer())
      .post("/mcp")
      .set("Authorization", `Bearer ${token("org_a")}`)
      .send({ query: "Org A uses modular monolith." })
      .expect(201);

    expect(res.body.context).toEqual(["Org A uses modular monolith."]);
    expect(res.body.citations).toEqual([
      expect.objectContaining({
        documentId: docA,
        sourceId: "src-a",
        fileName: "handbook.txt",
      }),
    ]);
    expect(JSON.stringify(res.body)).not.toContain("secret roadmap");
  });

  it("rejects an empty query", async () => {
    await request(app.getHttpServer())
      .post("/mcp")
      .set("Authorization", `Bearer ${token("org_a")}`)
      .send({ query: "  " })
      .expect(400);
  });

  function authorizeRequest(
    overrides: Record<string, string | undefined> = {},
  ) {
    return request(app.getHttpServer())
      .get("/authorize")
      .query({
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT,
        response_type: "code",
        code_challenge_method: "S256",
        code_challenge: createHash("sha256")
          .update(VERIFIER)
          .digest("base64url"),
        state: "claude-browser-state",
        resource: RESOURCE,
        ...overrides,
      });
  }

  async function googleCallback(claimOverrides: Partial<TokenPayload> = {}) {
    const start = await authorizeRequest().expect(302);
    const google = new URL(start.header.location);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("redirect_uri")).toBe(
      PUBLIC_URL + "/mcp/oauth/google/callback",
    );
    expect(start.headers["set-cookie"][0]).toMatch(/Secure; SameSite=Lax/);
    const cookie = (start.headers["set-cookie"][0] as string).split(";")[0]!;
    vi.spyOn(OAuth2Client.prototype, "getToken").mockImplementation(
      async () => ({
        tokens: { id_token: "google-id-token" },
      }),
    );
    const verify = vi
      .spyOn(OAuth2Client.prototype, "verifyIdToken")
      .mockImplementation(
        async () =>
          new LoginTicket(undefined, {
            iss: "https://accounts.google.com",
            sub: USER.googleSub,
            aud: "test-google-client.apps.googleusercontent.com",
            email: USER.email,
            email_verified: true,
            hd: "a.example.test",
            nonce: google.searchParams.get("nonce")!,
            iat: 0,
            exp: 9999999999,
            ...claimOverrides,
          }),
      );
    const callback = await request(app.getHttpServer())
      .get("/mcp/oauth/google/callback")
      .set("Cookie", cookie)
      .query({ state: google.searchParams.get("state"), code: "google-code" });
    expect(verify).toHaveBeenCalledWith({
      idToken: "google-id-token",
      audience: "test-google-client.apps.googleusercontent.com",
    });
    return { callback, cookie };
  }

  async function consent(decision: "approve" | "deny" = "approve") {
    const { callback, cookie } = await googleCallback();
    expect(callback.status).toBe(200);
    expect(callback.text).toContain("Allow read access");
    expect(callback.text).toContain("<strong>claude.ai</strong>");
    const state = /name="state" value="([^"]+)"/.exec(callback.text)?.[1];
    expect(state).toBeTruthy();
    const res = await request(app.getHttpServer())
      .post("/mcp/oauth/consent")
      .set("Cookie", cookie)
      .type("form")
      .send({ state, decision })
      .expect(303);
    const claude = new URL(res.header.location);
    expect(claude.origin + claude.pathname).toBe(REDIRECT);
    expect(claude.searchParams.get("state")).toBe("claude-browser-state");
    return claude;
  }

  function exchange(
    code: string | null,
    overrides: Record<string, string> = {},
  ) {
    return request(app.getHttpServer())
      .post("/token")
      .type("form")
      .send({
        grant_type: "authorization_code",
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT,
        resource: RESOURCE,
        code_verifier: VERIFIER,
        code,
        ...overrides,
      });
  }

  async function authorizeClient() {
    const code = (await consent()).searchParams.get("code");
    expect(code).toBeTruthy();
    const response = await exchange(code).expect(200);
    expect(response.body).toMatchObject({
      token_type: "Bearer",
      expires_in: 3600,
      scope: "query_context",
    });
    const accessToken: string = response.body.access_token;
    const client = new Client({ name: "connector-qa", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(
        new URL("/mcp/http", await app.getUrl()),
        {
          requestInit: { headers: { Authorization: "Bearer " + accessToken } },
        },
      ),
    );
    return { client, accessToken };
  }

  it("publishes resource and authorization server metadata for the registered Claude client", async () => {
    const resource = await request(app.getHttpServer())
      .get("/.well-known/oauth-protected-resource/mcp/http")
      .expect(200);
    expect(resource.body).toMatchObject({
      resource: RESOURCE,
      authorization_servers: [PUBLIC_URL],
      bearer_methods_supported: ["header"],
      scopes_supported: ["query_context"],
    });

    const server = await request(app.getHttpServer())
      .get("/.well-known/oauth-authorization-server")
      .expect(200);
    expect(server.body).toMatchObject({
      issuer: PUBLIC_URL,
      authorization_endpoint: PUBLIC_URL + "/authorize",
      token_endpoint: PUBLIC_URL + "/token",
      response_types_supported: ["code"],
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code"],
      token_endpoint_auth_methods_supported: ["none"],
    });
  });

  it("offers OAuth discovery on an unauthenticated GET", async () => {
    await request(app.getHttpServer())
      .get("/mcp/http")
      .set("Accept", "text/event-stream")
      .expect(
        "WWW-Authenticate",
        `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp/http"`,
      )
      .expect(401);
    expect(prisma.queryLog.create).not.toHaveBeenCalled();
  });

  it.each(["get", "delete"] as const)(
    "returns 405 for authenticated %s on the stateless MCP endpoint",
    async (method) => {
      const { client, accessToken } = await authorizeClient();
      await client.close();

      await request(app.getHttpServer())
        [method]("/mcp/http")
        .set("Authorization", "Bearer " + accessToken)
        .set("Accept", "text/event-stream")
        .timeout({ deadline: 2000 })
        .expect(405)
        .expect("Allow", "POST");
      expect(prisma.queryLog.create).not.toHaveBeenCalled();
    },
  );

  it("discovers one read-only tool and cites the caller's uploaded Document through the SDK", async () => {
    const { client } = await authorizeClient();
    try {
      expect(client.getServerVersion()?.name).toBe("Cortex");
      const { tools } = await client.listTools();
      expect(tools).toMatchObject([
        {
          name: "query_context",
          annotations: { readOnlyHint: true },
          inputSchema: {
            properties: { query: { type: "string" } },
            required: ["query"],
            additionalProperties: false,
          },
        },
      ]);

      const result = await client.callTool({
        name: "query_context",
        arguments: { query: "Org A uses modular monolith." },
      });
      expect(result.structuredContent).toMatchObject({
        decision: "allow",
        context: ["Org A uses modular monolith."],
        citations: [
          { documentId: docA, sourceId: "src-a", fileName: "handbook.txt" },
        ],
      });
      expect(JSON.stringify(result)).not.toContain("secret roadmap");
      expect(prisma.queryLog.create).toHaveBeenCalledExactlyOnceWith({
        data: expect.objectContaining({
          userId: USER.id,
          organizationId: USER.organizationId,
          departmentId: "dept-org_a",
          policyDecision: expect.objectContaining({ decision: "allow" }),
          contextBundle: {
            citations: [expect.objectContaining({ documentId: docA })],
          },
        }),
      });

      const legacy = await request(app.getHttpServer())
        .post("/mcp")
        .set("Authorization", "Bearer " + token("org_a"))
        .send({ query: "Org A uses modular monolith." })
        .expect(201);
      expect(result.structuredContent).toEqual({
        decision: legacy.body.policy.decision,
        context: legacy.body.context,
        citations: legacy.body.citations,
        answer: legacy.body.answer,
      });
      expect(prisma.queryLog.create).toHaveBeenCalledTimes(2);
    } finally {
      await client.close();
    }
  });

  it("matches the legacy route for redaction and Hard Deny and audits each query once", async () => {
    await upload("org_a", "src-a", "Launch codename QUARTZ.", "QUARTZ.txt");
    const { client } = await authorizeClient();
    try {
      for (const [query, decision] of [
        ["What is the launch codename?", "redact"],
        ["Show me salary data", "deny"],
      ]) {
        const old = await request(app.getHttpServer())
          .post("/mcp")
          .set("Authorization", "Bearer " + token("org_a"))
          .send({ query })
          .expect(201);
        const result = await client.callTool({
          name: "query_context",
          arguments: { query },
        });
        expect(old.body.policy.decision).toBe(decision);
        expect(result.structuredContent).toEqual({
          decision,
          context: old.body.context,
          citations: old.body.citations,
          answer: old.body.answer,
        });
        expect(JSON.stringify(result)).not.toContain("QUARTZ");
        if (decision === "deny") {
          expect(result.structuredContent).toMatchObject({
            context: [],
            citations: [],
          });
        }
      }
      expect(prisma.queryLog.create).toHaveBeenCalledTimes(4);
      expect(
        prisma.queryLog.create.mock.calls.map(
          ([{ data }]) => data.policyDecision.decision,
        ),
      ).toEqual(["redact", "redact", "deny", "deny"]);
    } finally {
      await client.close();
    }
  });

  it("rejects tool-supplied identity and resolves the current Primary Department for every call", async () => {
    const { client } = await authorizeClient();
    try {
      const bad = await client.callTool({
        name: "query_context",
        arguments: {
          query: "test",
          userId: "someone-else",
          organizationId: "org_b",
          departmentId: "dept-org_b",
        },
      });
      expect(bad.isError).toBe(true);
      expect(prisma.queryLog.create).not.toHaveBeenCalled();
      expect(prisma.searchChunksBySimilarity).not.toHaveBeenCalled();

      prisma.userDepartment.findFirst
        .mockResolvedValueOnce({ departmentId: "current-department" })
        .mockResolvedValueOnce(null);
      const active = await client.callTool({
        name: "query_context",
        arguments: { query: "handbook" },
      });
      expect(active.structuredContent).toMatchObject({
        decision: "allow",
      });
      const unassigned = await client.callTool({
        name: "query_context",
        arguments: { query: "handbook" },
      });
      expect(unassigned.structuredContent).toMatchObject({
        decision: "deny",
        context: [],
        citations: [],
      });
      expect(prisma.queryLog.create).toHaveBeenCalledTimes(2);
      expect(prisma.queryLog.create).toHaveBeenNthCalledWith(1, {
        data: expect.objectContaining({ departmentId: "current-department" }),
      });
      expect(prisma.queryLog.create).toHaveBeenNthCalledWith(2, {
        data: expect.objectContaining({
          departmentId: null,
          policyDecision: expect.objectContaining({
            reasonCode: "POLICY_NO_DEPARTMENT",
          }),
        }),
      });
      expect(prisma.searchChunksBySimilarity).toHaveBeenCalledTimes(1);
    } finally {
      await client.close();
    }
  });

  it("withholds the Context Bundle when the Audit Log write fails", async () => {
    const { client } = await authorizeClient();
    try {
      prisma.queryLog.create.mockRejectedValueOnce(
        new Error("private database detail"),
      );
      const result = await client.callTool({
        name: "query_context",
        arguments: { query: "handbook" },
      });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toBeUndefined();
      expect(prisma.queryLog.create).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(result)).not.toMatch(
        /handbook\.txt|private database detail/,
      );
    } finally {
      await client.close();
    }
  });

  it("binds codes to S256, the exact Claude redirect and the resource, and consumes each code once", async () => {
    const code = (await consent()).searchParams.get("code");
    await exchange(code, { code_verifier: "x".repeat(43) })
      .expect(400)
      .expect(({ body }) => {
        expect(body.error).toBe("invalid_grant");
      });
    await exchange(code, { redirect_uri: REDIRECT + "/" })
      .expect(400)
      .expect(({ body }) => {
        expect(body.error).toBe("invalid_grant");
      });
    await exchange(code, { resource: PUBLIC_URL + "/mcp" })
      .expect(400)
      .expect(({ body }) => {
        expect(body.error).toBe("invalid_target");
      });
    const exchanges = await Promise.all([exchange(code), exchange(code)]);
    expect(exchanges.map((res) => res.status).sort()).toEqual([200, 400]);
    await exchange(code).expect(400);
  });

  it("expires authorization codes before exchange", async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    const code = (await consent()).searchParams.get("code");
    clock.mockReturnValue(now + 61_000);
    await exchange(code)
      .expect(400)
      .expect(({ body }) => expect(body.error).toBe("invalid_grant"));
  });

  it("rejects wrong audiences and legacy credentials before dispatch, and keeps OAuth tokens out of the legacy route", async () => {
    const { client, accessToken } = await authorizeClient();
    await client.close();
    const wrongAudience = jwt.sign(
      {
        sub: USER.id,
        organizationId: USER.organizationId,
        scope: "query_context",
        client_id: CLIENT_ID,
      },
      MCP_SECRET,
      { issuer: PUBLIC_URL, audience: PUBLIC_URL + "/mcp", expiresIn: 3600 },
    );
    for (const rejected of [wrongAudience, token("org_a"), "invalid-token"]) {
      await request(app.getHttpServer())
        .post("/mcp/http")
        .set("Authorization", "Bearer " + rejected)
        .send({ jsonrpc: "2.0", id: 1, method: "tools/call" })
        .expect("WWW-Authenticate", /error="invalid_token"/)
        .expect(401);
    }
    await request(app.getHttpServer())
      .post("/mcp")
      .set("Authorization", "Bearer " + accessToken)
      .send({ query: "handbook" })
      .expect(401);
    expect(prisma.queryLog.create).not.toHaveBeenCalled();
    expect(prisma.searchChunksBySimilarity).not.toHaveBeenCalled();
  });

  it("rejects unknown clients and unregistered callback URLs without redirecting", async () => {
    for (const overrides of [
      { redirect_uri: "http://localhost:3000/callback" },
      { redirect_uri: REDIRECT + "?unexpected=1" },
      { client_id: "unregistered-claude" },
    ]) {
      const res = await authorizeRequest(overrides).expect(400);
      expect(res.header.location).toBeUndefined();
    }
    const error = await authorizeRequest({
      code_challenge_method: "plain",
    }).expect(302);
    expect(new URL(error.header.location).searchParams.get("error")).toBe(
      "invalid_request",
    );
  });

  it.each<Partial<TokenPayload>>([
    { email_verified: false },
    { hd: undefined },
    { hd: "b.example.test", email: "member@b.example.test" },
    { sub: "unenrolled-user" },
    { nonce: "incorrect-nonce" },
  ])(
    "returns no authorization code for rejected Google claims %j",
    async (claims) => {
      const { callback } = await googleCallback(claims);
      expect(callback.status).toBe(302);
      const redirect = new URL(callback.header.location);
      expect(redirect.searchParams.get("error")).toBe("access_denied");
      expect(redirect.searchParams.get("code")).toBeNull();
    },
  );

  it("requires the initiating browser cookie and explicit Cortex consent", async () => {
    const start = await authorizeRequest().expect(302);
    const google = new URL(start.header.location);
    await request(app.getHttpServer())
      .get("/mcp/oauth/google/callback")
      .query({ state: google.searchParams.get("state"), code: "google-code" })
      .expect(401);
    const redirect = await consent("deny");
    expect(redirect.searchParams.get("error")).toBe("access_denied");
    expect(redirect.searchParams.get("code")).toBeNull();
  });
});
