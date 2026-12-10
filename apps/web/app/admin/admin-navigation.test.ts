import assert from "node:assert/strict";
import test from "node:test";
import { getCurrentAdminRoute } from "./admin-navigation.ts";

test("admin navigation identifies the current route without matching siblings", () => {
  assert.equal(getCurrentAdminRoute("/admin/users")?.href, "/admin/users");
  assert.equal(getCurrentAdminRoute("/admin/users/details"), undefined);
  assert.equal(getCurrentAdminRoute("/admin/unknown"), undefined);
});
