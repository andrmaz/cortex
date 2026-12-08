import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readBody(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 16_384) throw new Error("Request body too large");
  }
  const body: unknown = JSON.parse(text);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Expected a JSON object");
  }
  return Object.fromEntries(Object.entries(body));
}

export async function startFixture({
  mode,
  port = 4400,
}: {
  mode: string | undefined;
  port?: number;
}): Promise<{ url: string; close: () => Promise<void> }> {
  if (mode !== "development" && mode !== "test") {
    throw new Error("Offline QA requires NODE_ENV=development or test");
  }

  // Each listener owns its seed and mutations. Restart to reset; add page data here.
  let organization = {
    id: "offline-organization",
    name: "Offline QA Organization",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const admin = {
    id: "offline-admin",
    email: "admin@offline.test",
    role: "admin",
    organizationId: organization.id,
    departmentIds: [],
    primaryDepartmentId: null,
  };

  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const method = request.method;
    if (method === "POST" && path === "/auth/session") {
      let body: Record<string, unknown>;
      try {
        body = await readBody(request);
      } catch {
        send(response, 400, { message: "Expected a small JSON object" });
        return;
      }
      if (body.code !== "offline-admin-code") {
        send(response, 400, { message: "Invalid offline session code" });
        return;
      }
      send(response, 200, { accessToken: "offline-admin-token" });
      return;
    }

    const isMe = method === "GET" && path === "/api/me";
    const isList = method === "GET" && path === "/api/admin/organizations";
    const edit =
      method === "PATCH" && /^\/api\/admin\/organizations\/([^/]+)$/.exec(path);
    // Register additional supported page contracts here; unsupported calls never succeed.
    if (!isMe && !isList && !edit) {
      send(response, 404, {
        message: `Unsupported offline route: ${method} ${path}`,
      });
      return;
    }
    if (request.headers.authorization !== "Bearer offline-admin-token") {
      send(response, 401, { message: "Invalid offline bearer token" });
      return;
    }
    if (isMe) {
      send(response, 200, admin);
      return;
    }
    if (isList) {
      send(response, 200, [organization]);
      return;
    }
    if (edit && edit[1] !== organization.id) {
      send(response, 403, { message: "Organization access denied" });
      return;
    }
    let body: Record<string, unknown>;
    try {
      body = await readBody(request);
    } catch {
      send(response, 400, { message: "Expected a small JSON object" });
      return;
    }
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || !body.name.trim()) {
        send(response, 400, { message: "name must be a non-empty string" });
        return;
      }
      organization = {
        ...organization,
        name: body.name.trim(),
        updatedAt: "2026-01-02T00:00:00.000Z",
      };
    }
    send(response, 200, organization);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Expected TCP listener");
  return {
    url: `http://${address.address}:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
