import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFixture } from "./fixture.ts";

const authorization = { Authorization: "Bearer offline-admin-token" };
const seed = {
  id: "offline-organization",
  name: "Offline QA Organization",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

test("invalid session codes and malformed JSON are rejected", async (t) => {
  const fixture = await startFixture({ mode: "test", port: 0 });
  t.after(() => fixture.close());
  for (const body of ["{}", '{"code":"wrong"}', '{"code":null}', "null", "{"]) {
    const response = await fetch(`${fixture.url}/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    assert.equal(response.status, 400);
    assert.equal(typeof (await response.json()).message, "string");
  }
});

test("every supported API route requires the fixture bearer token", async (t) => {
  const fixture = await startFixture({ mode: "test", port: 0 });
  t.after(() => fixture.close());
  const invalidHeaders: Record<string, string>[] = [
    {},
    { Authorization: "Bearer wrong" },
  ];
  for (const headers of invalidHeaders) {
    for (const [method, path] of [
      ["GET", "/api/me"],
      ["GET", "/api/admin/organizations"],
      ["PATCH", `/api/admin/organizations/${seed.id}`],
    ]) {
      const response = await fetch(`${fixture.url}${path}`, {
        method,
        headers,
      });
      assert.equal(response.status, 401);
      assert.equal(typeof (await response.json()).message, "string");
    }
  }
});

test("tenant-scoped edits persist on reread, and a new fixture resets state", async (t) => {
  const fixture = await startFixture({ mode: "test", port: 0 });
  t.after(() => fixture.close());
  const list = () =>
    fetch(`${fixture.url}/api/admin/organizations`, { headers: authorization });
  assert.deepEqual(await (await list()).json(), [seed]);
  const response = await fetch(
    `${fixture.url}/api/admin/organizations/${seed.id}`,
    {
      method: "PATCH",
      headers: { ...authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "  Renamed Offline Organization  " }),
    },
  );
  assert.equal(response.status, 200);
  const updated = {
    ...seed,
    name: "Renamed Offline Organization",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
  assert.deepEqual(await response.json(), updated);
  assert.deepEqual(await (await list()).json(), [updated]);
  const restarted = await startFixture({ mode: "test", port: 0 });
  t.after(() => restarted.close());
  assert.deepEqual(
    await (
      await fetch(`${restarted.url}/api/admin/organizations`, {
        headers: authorization,
      })
    ).json(),
    [seed],
  );
});

test("bad edits do not mutate the tenant and unsupported routes fail explicitly", async (t) => {
  const fixture = await startFixture({ mode: "test", port: 0 });
  t.after(() => fixture.close());
  for (const name of ["", "   ", 42, null, [], {}]) {
    const response = await fetch(
      `${fixture.url}/api/admin/organizations/${seed.id}`,
      {
        method: "PATCH",
        headers: authorization,
        body: JSON.stringify({ name }),
      },
    );
    assert.equal(response.status, 400);
  }
  for (const body of ["{", "null", "[]"]) {
    assert.equal(
      (
        await fetch(`${fixture.url}/api/admin/organizations/${seed.id}`, {
          method: "PATCH",
          headers: authorization,
          body,
        })
      ).status,
      400,
    );
  }
  assert.equal(
    (
      await fetch(
        `${fixture.url}/api/admin/organizations/another-organization`,
        {
          method: "PATCH",
          headers: authorization,
          body: '{"name":"Other"}',
        },
      )
    ).status,
    403,
  );
  const noOp = await fetch(
    `${fixture.url}/api/admin/organizations/${seed.id}`,
    {
      method: "PATCH",
      headers: authorization,
      body: "{}",
    },
  );
  assert.equal(noOp.status, 200);
  assert.deepEqual(await noOp.json(), seed);
  for (const [method, path] of [
    ["GET", "/missing"],
    ["POST", "/api/admin/organizations"],
    ["DELETE", "/api/me"],
  ]) {
    const response = await fetch(`${fixture.url}${path}`, {
      method,
      headers: authorization,
    });
    assert.equal(response.status, 404);
    assert.equal(typeof (await response.json()).message, "string");
  }
});

test("listener binds loopback only and startup fails closed outside explicit local modes", async (t) => {
  const fixture = await startFixture({ mode: "development", port: 0 });
  t.after(() => fixture.close());
  assert.equal(new URL(fixture.url).hostname, "127.0.0.1");
  for (const mode of [undefined, "production", "staging", ""]) {
    await assert.rejects(startFixture({ mode, port: 0 }), /NODE_ENV/);
    const env = { ...process.env };
    // Next narrows ProcessEnv.NODE_ENV; exercise invalid runtime values in the child.
    if (mode === undefined) Reflect.deleteProperty(env, "NODE_ENV");
    else Reflect.set(env, "NODE_ENV", mode);
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./serve.ts", import.meta.url))],
      {
        env,
        encoding: "utf8",
        timeout: 5000,
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /NODE_ENV/);
    assert.doesNotMatch(result.stdout, /listening/);
  }
});
