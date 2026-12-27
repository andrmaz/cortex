import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { User } from "db/client";
import { runWithoutOrgScope } from "db";

import type { GoogleIdentity } from "./auth.types";
import { registeredOrganization } from "./workspace";

export interface DepartmentAssignments {
  departmentIds: string[];
  primaryDepartmentId: string | null;
}

import { isPrismaUniqueConstraintError } from "../common/prisma-errors";

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Looks up a user by their Google identity, independent of organization —
   * this runs during login, before the caller's org is known, so it must
   * bypass org scoping deliberately via `runWithoutOrgScope`.
   */
  async findByGoogleSub(googleSub: string): Promise<User | null> {
    return runWithoutOrgScope(() =>
      this.prisma.user.findUnique({ where: { googleSub } }),
    );
  }

  /** Cross-organization lookup used by the dev-only fixture login. */
  async findByEmail(email: string): Promise<User | null> {
    return runWithoutOrgScope(() =>
      this.prisma.user.findUnique({ where: { email } }),
    );
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /**
   * Resolves the department scope used to enrich the authenticated user's
   * session view (`GET /api/me`). Reads directly from the UserDepartment
   * junction rather than a token claim so that admin-driven department
   * assignment changes are visible immediately, without waiting for the
   * user's JWT to expire and be reissued.
   */
  async getDepartmentAssignments(
    userId: string,
  ): Promise<DepartmentAssignments> {
    const assignments = await this.prisma.userDepartment.findMany({
      where: { userId },
      select: { departmentId: true, isPrimary: true },
    });

    const primary = assignments.find((assignment) => assignment.isPrimary);

    return {
      departmentIds: assignments.map((assignment) => assignment.departmentId),
      primaryDepartmentId: primary?.departmentId ?? null,
    };
  }

  /** Called with server-verified Google claims before the Organization scope exists. */
  async findOrCreate(input: GoogleIdentity): Promise<User> {
    const organizationId = registeredOrganization(input);
    const { googleSub } = input;
    const email = input.email.toLowerCase();
    return runWithoutOrgScope(async () => {
      const organization = await this.prisma.organization.findUnique({
        where: { id: organizationId },
      });
      if (!organization) throw new UnauthorizedException();

      // Older records may preserve case. Prisma uses ILIKE for insensitive
      // equality on PostgreSQL, so escape backslashes and wildcard characters
      // in addresses.
      const collision = await this.prisma.user.findFirst({
        where: {
          googleSub: { not: googleSub },
          email: {
            equals: email.replace(/\\/g, "\\\\").replace(/[%_]/g, "\\$&"),
            mode: "insensitive",
          },
        },
        select: { id: true },
      });
      if (collision) throw new UnauthorizedException();

      let user = await this.prisma.user.findUnique({ where: { googleSub } });
      if (!user) {
        try {
          return await this.prisma.user.create({
            data: { organizationId, googleSub, email, role: "member" },
          });
        } catch (error) {
          if (!isPrismaUniqueConstraintError(error)) throw error;
          // Another callback may have won. Never link an email collision.
          user = await this.prisma.user.findUnique({ where: { googleSub } });
        }
      }
      if (
        !user ||
        user.organizationId !== organizationId ||
        user.email.toLowerCase() !== email
      )
        throw new UnauthorizedException();
      return user;
    });
  }
}
