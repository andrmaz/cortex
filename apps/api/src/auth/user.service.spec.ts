import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Test, type TestingModule } from "@nestjs/testing";
import { UnauthorizedException } from "@nestjs/common";
import { UserService } from "./user.service";
import { PrismaService } from "../prisma/prisma.service";

const mockUser = {
  id: "user-1",
  email: "alice@acme.com",
  googleSub: "google-sub-123",
  organizationId: "org-1",
  role: "member",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockOrg = { id: "org-1", name: "Acme Ltd" };

const mockPrisma = {
  user: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  organization: {
    findUnique: vi.fn(),
  },
  userDepartment: {
    findMany: vi.fn(),
  },
};

describe("UserService", () => {
  let service: UserService;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  describe("findOrCreate", () => {
    const identity = {
      googleSub: mockUser.googleSub,
      email: mockUser.email,
      hostedDomain: "ACME.com",
    };
    beforeEach(() => {
      vi.stubEnv("GOOGLE_WORKSPACE_ORGANIZATIONS", "acme.com=org-1");
      mockPrisma.organization.findUnique.mockResolvedValue(mockOrg);
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each([
      "",
      "example.org=org-1",
      "acme.com=org-1,ACME.COM=org-2",
      "acme.com=org-1,other.org=org-1",
      "acme.com=org-1,*.org=org-2",
      "acme.com=",
    ])(
      "denies returning Users with unknown or invalid registrations %s",
      async (config) => {
        vi.stubEnv("GOOGLE_WORKSPACE_ORGANIZATIONS", config);
        await expect(service.findOrCreate(identity)).rejects.toThrow(
          UnauthorizedException,
        );
      },
    );

    it.each([
      { hostedDomain: "" },
      { hostedDomain: "other.com" },
      { googleSub: " " },
      { email: "alice@@acme.com" },
      { email: "@acme.com" },
    ])("denies invalid claims %j", async (claims) => {
      await expect(
        service.findOrCreate({ ...identity, ...claims }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it("requires the registered Organization to exist", async () => {
      mockPrisma.organization.findUnique.mockResolvedValue(null);
      await expect(service.findOrCreate(identity)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it("refuses to move a returning User", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        organizationId: "another",
      });
      await expect(service.findOrCreate(identity)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it.each([null, { ...mockUser, organizationId: "another" }])(
      "checks identity and Organization after a unique conflict",
      async (winner) => {
        mockPrisma.user.findUnique
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(winner);
        mockPrisma.user.create.mockRejectedValue({ code: "P2002" });
        await expect(service.findOrCreate(identity)).rejects.toThrow(
          UnauthorizedException,
        );
      },
    );

    it("propagates database failures", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockRejectedValue(new Error("Connection refused"));
      await expect(service.findOrCreate(identity)).rejects.toThrow(
        "Connection refused",
      );
    });
  });

  describe("getDepartmentAssignments", () => {
    it("returns departmentIds and the primary department when one is set", async () => {
      mockPrisma.userDepartment.findMany.mockResolvedValue([
        { departmentId: "dept-1", isPrimary: false },
        { departmentId: "dept-2", isPrimary: true },
      ]);

      const result = await service.getDepartmentAssignments("user-1");

      expect(result).toEqual({
        departmentIds: ["dept-1", "dept-2"],
        primaryDepartmentId: "dept-2",
      });
      expect(mockPrisma.userDepartment.findMany).toHaveBeenCalledWith({
        where: { userId: "user-1" },
        select: { departmentId: true, isPrimary: true },
      });
    });

    it("returns an empty departmentIds array and null primary when unassigned", async () => {
      mockPrisma.userDepartment.findMany.mockResolvedValue([]);

      const result = await service.getDepartmentAssignments("user-1");

      expect(result).toEqual({ departmentIds: [], primaryDepartmentId: null });
    });

    it("returns null primary when no assignment is flagged primary", async () => {
      mockPrisma.userDepartment.findMany.mockResolvedValue([
        { departmentId: "dept-1", isPrimary: false },
      ]);

      const result = await service.getDepartmentAssignments("user-1");

      expect(result.primaryDepartmentId).toBeNull();
      expect(result.departmentIds).toEqual(["dept-1"]);
    });

    it("resolves to the first primary-flagged row if more than one is (unexpectedly) marked primary", async () => {
      mockPrisma.userDepartment.findMany.mockResolvedValue([
        { departmentId: "dept-1", isPrimary: true },
        { departmentId: "dept-2", isPrimary: true },
      ]);

      const result = await service.getDepartmentAssignments("user-1");

      expect(result.primaryDepartmentId).toBe("dept-1");
      expect(result.departmentIds).toEqual(["dept-1", "dept-2"]);
    });
  });
});
