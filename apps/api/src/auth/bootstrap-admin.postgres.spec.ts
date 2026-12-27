import { randomUUID } from "node:crypto";
import { runWithoutOrgScope } from "db";
import { it, expect, vi } from "vitest";
import { PrismaService } from "../prisma/prisma.service";
import { UserService } from "./user.service";
import { bootstrapAdmin } from "./bootstrap-admin";

it("admits concurrent Workspace logins and promotes only the first matching Admin", async () => {
  const db = new PrismaService();
  const users = new UserService(db);
  const organizationId = randomUUID();
  const hostedDomain = organizationId + ".test";
  const candidate = (name: string) => ({
    organizationId,
    googleSub: randomUUID(),
    email: name + "@" + hostedDomain,
    hostedDomain,
  });
  const alice = candidate("alice");
  const bob = candidate("bob");
  vi.stubEnv(
    "GOOGLE_WORKSPACE_ORGANIZATIONS",
    hostedDomain + "=" + organizationId,
  );
  try {
    await runWithoutOrgScope(() =>
      db.organization.create({
        data: { id: organizationId, name: "Example " + organizationId },
      }),
    );
    const legacy = candidate("Leg_acy");
    await runWithoutOrgScope(() =>
      db.user.create({
        data: {
          organizationId,
          googleSub: legacy.googleSub,
          email: legacy.email,
          role: "member",
        },
      }),
    );
    await expect(users.findOrCreate(candidate("leg_acy"))).rejects.toThrow();
    await users.findOrCreate(candidate("legxacy"));
    await users.findOrCreate(candidate("legxac_"));
    const [first, again] = await Promise.all([
      users.findOrCreate(alice),
      users.findOrCreate(alice),
    ]);
    expect(first.role).toBe("member");
    expect(again.id).toBe(first.id);
    await expect(users.findOrCreate(candidate("alice"))).rejects.toThrow();
    await users.findOrCreate(bob);
    for (const mismatch of [
      { googleSub: bob.googleSub },
      { email: bob.email },
      { organizationId: randomUUID() },
      { hostedDomain: "other.test" },
    ]) {
      await expect(bootstrapAdmin({ ...alice, ...mismatch })).rejects.toThrow();
    }
    const outcomes = await Promise.allSettled([
      bootstrapAdmin(alice),
      bootstrapAdmin(bob),
    ]);
    expect(outcomes.map((result) => result.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const [admin, member] =
      outcomes[0].status === "fulfilled" ? [alice, bob] : [bob, alice];
    await bootstrapAdmin(admin);
    await expect(bootstrapAdmin(member)).rejects.toThrow();
    expect((await users.findOrCreate(admin)).role).toBe("admin");
    expect((await users.findOrCreate(member)).role).toBe("member");
  } finally {
    vi.unstubAllEnvs();
    await runWithoutOrgScope(() =>
      db.organization.deleteMany({ where: { id: organizationId } }),
    );
    await db.onModuleDestroy();
  }
});
