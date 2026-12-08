import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type {
  IncomingMessage,
  Server,
  ServerResponse,
} from "node:http";

const maxBodyLength = 16_384;
const adminToken = "offline-admin-token";
const sessionCode = "offline-admin-code";

type Organization = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

type FixtureState = {
  organization: Organization;
  admin: {
    id: string;
    email: string;
    role: string;
    organizationId: string;
    departmentIds: string[];
    primaryDepartmentId: string | null;
  };
};

type ApiRoute =
  | { kind: "me" }
  | { kind: "organizations" }
  | { kind: "organization-edit"; id: string };

type FixtureRoute = { kind: "session" } | ApiRoute;

const staticRoutes = new Map<string, FixtureRoute>([
  ["POST /auth/session", { kind: "session" }],
  ["GET /api/me", { kind: "me" }],
  ["GET /api/admin/organizations", { kind: "organizations" }],
]);

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readRequestText(request: IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > maxBodyLength) throw new Error("Request body too large");
  }
  return text;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseBody(text: string): Record<string, unknown> {
  const body: unknown = JSON.parse(text);
  if (!isJsonObject(body)) {
    throw new Error("Expected a JSON object");
  }
  return body;
}

async function readBody(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  return parseBody(await readRequestText(request));
}

function createFixtureState(): FixtureState {
  const organization = {
    id: "offline-organization",
    name: "Offline QA Organization",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  return {
    organization,
    admin: {
      id: "offline-admin",
      email: "admin@offline.test",
      role: "admin",
      organizationId: organization.id,
      departmentIds: [],
      primaryDepartmentId: null,
    },
  };
}

function findRoute(
  method: string | undefined,
  path: string,
): FixtureRoute | undefined {
  const route = staticRoutes.get(`${method} ${path}`);
  if (route) return route;
  const edit =
    method === "PATCH" && /^\/api\/admin\/organizations\/([^/]+)$/.exec(path);
  if (edit) return { kind: "organization-edit", id: edit[1]! };
}

async function handleSession(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  let body: Record<string, unknown>;
  try {
    body = await readBody(request);
  } catch {
    send(response, 400, { message: "Expected a small JSON object" });
    return;
  }
  if (body.code !== sessionCode) {
    send(response, 400, { message: "Invalid offline session code" });
    return;
  }
  send(response, 200, { accessToken: adminToken });
}

function parseOrganizationName(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name || null;
}

async function handleOrganizationEdit(
  request: IncomingMessage,
  response: ServerResponse,
  state: FixtureState,
): Promise<void> {
  let body: Record<string, unknown>;
  try {
    body = await readBody(request);
  } catch {
    send(response, 400, { message: "Expected a small JSON object" });
    return;
  }
  const name = parseOrganizationName(body.name);
  if (name === null) {
    send(response, 400, { message: "name must be a non-empty string" });
    return;
  }
  if (name !== undefined) {
    state.organization = {
      ...state.organization,
      name,
      updatedAt: "2026-01-02T00:00:00.000Z",
    };
  }
  send(response, 200, state.organization);
}

async function handleApiRequest(
  request: IncomingMessage,
  response: ServerResponse,
  route: ApiRoute,
  state: FixtureState,
): Promise<void> {
  if (request.headers.authorization !== `Bearer ${adminToken}`) {
    send(response, 401, { message: "Invalid offline bearer token" });
    return;
  }
  await handleAuthorizedApiRequest(request, response, route, state);
}

async function handleOrganizationRoute(
  request: IncomingMessage,
  response: ServerResponse,
  route: Extract<ApiRoute, { kind: "organization-edit" }>,
  state: FixtureState,
): Promise<void> {
  if (route.id !== state.organization.id) {
    send(response, 403, { message: "Organization access denied" });
    return;
  }
  await handleOrganizationEdit(request, response, state);
}

async function handleAuthorizedApiRequest(
  request: IncomingMessage,
  response: ServerResponse,
  route: ApiRoute,
  state: FixtureState,
): Promise<void> {
  switch (route.kind) {
    case "me":
      send(response, 200, state.admin);
      return;
    case "organizations":
      send(response, 200, [state.organization]);
      return;
    case "organization-edit":
      await handleOrganizationRoute(request, response, route, state);
  }
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  state: FixtureState,
): Promise<void> {
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  const route = findRoute(request.method, path);
  if (!route) {
    send(response, 404, {
      message: `Unsupported offline route: ${request.method} ${path}`,
    });
    return;
  }
  if (route.kind === "session") {
    await handleSession(request, response);
    return;
  }
  await handleApiRequest(request, response, route, state);
}

function assertSupportedMode(mode: string | undefined): void {
  if (mode !== "development" && mode !== "test") {
    throw new Error("Offline QA requires NODE_ENV=development or test");
  }
}

async function listen(server: Server, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
}

function getAddress(server: Server): AddressInfo {
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected TCP listener");
  }
  return address;
}

function closeServer(server: Server): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
    server.closeAllConnections();
  });
}

export async function startFixture({
  mode,
  port = 4400,
}: {
  mode: string | undefined;
  port?: number;
}): Promise<{ url: string; close: () => Promise<void> }> {
  assertSupportedMode(mode);
  const state = createFixtureState();
  const server = createServer((request, response) =>
    handleRequest(request, response, state),
  );
  await listen(server, port);
  const address = getAddress(server);
  return {
    url: `http://${address.address}:${address.port}`,
    close: () => closeServer(server),
  };
}
