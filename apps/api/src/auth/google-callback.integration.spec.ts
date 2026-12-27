import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { Test } from "@nestjs/testing";
import type { ExecutionContext, INestApplication } from "@nestjs/common";
import request from "supertest";
import { AuthModule } from "./auth.module";
import { AuthService } from "./auth.service";
import { PrismaService } from "../prisma/prisma.service";
import { GoogleStrategy } from "./strategies/google.strategy";
import { GoogleAuthGuard } from "./guards/google-auth.guard";

describe("Google Workspace callback", () => {
  const member = {
    id: "user",
    googleSub: "subject",
    email: "alice@example.org",
    organizationId: "org",
    role: "member",
  };
  const user = { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() };
  let app: INestApplication;
  let profile: Parameters<GoogleStrategy["validate"]>[2];

  beforeAll(async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "test");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "test");
    vi.stubEnv("JWT_SECRET", "test");
    vi.stubEnv("GOOGLE_WORKSPACE_ORGANIZATIONS", "example.org=org");
    const module = await Test.createTestingModule({ imports: [AuthModule] })
      .overrideProvider(PrismaService)
      .useValue({
        user,
        organization: { findUnique: async () => ({ id: "org" }) },
      })
      .overrideGuard(GoogleAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          context.switchToHttp().getRequest().user = app
            .get(GoogleStrategy)
            .validate("", "", profile);
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    profile = {
      id: member.googleSub,
      emails: [{ value: member.email, verified: true }],
      _json: { hd: "example.org" },
    };
    user.findUnique.mockResolvedValue(member);
  });
  const callback = () =>
    request(app.getHttpServer()).get("/auth/google/callback?hd=example.org");

  it.each(["new", "member", "admin"])(
    "exchanges a code once for a %s User",
    async (role) => {
      user.findUnique.mockResolvedValue(
        role === "new" ? null : { ...member, role },
      );
      user.create.mockResolvedValue(member);
      const response = await callback().expect(302);
      const code = new URL(response.headers.location).searchParams.get("code");
      expect(code).toBeTruthy();
      const exchange = () =>
        request(app.getHttpServer()).post("/auth/session").send({ code });
      const { body } = await exchange().expect(200);
      expect(app.get(AuthService).verifyToken(body.accessToken)).toMatchObject({
        sub: "user",
        organizationId: "org",
        role: role === "new" ? "member" : role,
      });
      await exchange().expect(401);
    },
  );

  it.each([
    { problem: "missing hosted domain", claims: { _json: {} } },
    {
      problem: "unverified email",
      claims: { emails: [{ value: member.email, verified: false }] },
    },
  ])("rejects $problem before the controller", async ({ claims }) => {
    profile = { ...profile, ...claims };
    const response = await callback().expect(401);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(response.headers.location).toBeUndefined();
  });

  it.each([
    {
      problem: "hosted domain mismatch",
      setup: () => {
        profile._json.hd = "other.org";
      },
    },
    {
      problem: "identity collision",
      setup: () => {
        user.findUnique.mockResolvedValue(null);
        user.create.mockRejectedValue({ code: "P2002" });
      },
    },
    {
      problem: "Organization conflict",
      setup: () => {
        user.findUnique.mockResolvedValue({
          ...member,
          organizationId: "other",
        });
      },
    },
    {
      problem: "stored email conflict",
      setup: () => {
        user.findUnique.mockResolvedValue({
          ...member,
          email: "bob@example.org",
        });
      },
    },
  ])("issues no session on $problem", async ({ setup }) => {
    setup();
    const response = await callback().expect(302);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(new URL(response.headers.location).search).toBe(
      "?error=authentication_failed",
    );
  });
});
