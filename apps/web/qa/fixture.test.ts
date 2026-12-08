import assert from "node:assert/strict";
import { test } from "node:test";
import { startFixture } from "./fixture.ts";

test("the callback exchanges the synthetic code for an admin session", async (t) => {
  const fixture = await startFixture({ mode: "test", port: 0 });
  t.after(() => fixture.close());
  const response = await fetch(`${fixture.url}/auth/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: "offline-admin-code" }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    accessToken: "offline-admin-token",
  });
  const me = await fetch(`${fixture.url}/api/me`, {
    headers: { Authorization: "Bearer offline-admin-token" },
  });
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), {
    id: "offline-admin",
    email: "admin@offline.test",
    role: "admin",
    organizationId: "offline-organization",
    departmentIds: [],
    primaryDepartmentId: null,
  });
});
