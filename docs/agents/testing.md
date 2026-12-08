# Testing

## Testing principles

- Test observable behavior and contracts, not implementation details.
- Prefer narrow, reproducible verification tied to changed behavior.
- Do not claim tests passed unless you ran them.

## Execution rules

- Run the most relevant lint and type-check commands for affected workspaces.
- If no reliable automated tests exist for changed code, include manual verification steps.

## QA login fixture

Real Google login is unavailable to QA. Seed a fake org and sign in:

1. Export the env vars first, in the same shell for the seed and the API. The seed aborts without `CORTEX_DEV_LOGIN=true` and refuses `NODE_ENV=production`; the login endpoint is 404 unless `NODE_ENV` is `development` or `test`.
   - PowerShell: `$env:CORTEX_DEV_LOGIN = "true"; $env:NODE_ENV = "development"`
   - bash: `export CORTEX_DEV_LOGIN=true NODE_ENV=development`
2. `pnpm --filter @cortex/api seed:fixture` (creates org `fixture.test`, admin `qa-admin@fixture.test`, department `QA`; idempotent).
3. Start the API from the same shell so it sees the same env vars.
4. Open `http://localhost:4000/auth/dev-login`; it signs in only the fixture admin and redirects to the web app with a session.

## Offline admin browser QA (no database or OAuth)

Use Node 24+ and the repository's pnpm version. Install dependencies once with
`pnpm install --prefer-offline --frozen-lockfile`. Thereafter this walkthrough
needs only the web app and the standalone fixture: stop the real API and
PostgreSQL; no `DATABASE_URL`, Google credentials, or dev-login seed is needed.

From the repository root, in terminal 1:

```sh
NODE_ENV=development node --experimental-strip-types apps/web/qa/serve.ts
```

The fixture listens only on `127.0.0.1:4400`. To change its port, prefix that
command with `CORTEX_QA_PORT=4401` and use that port in `CORTEX_API_URL` below.
Startup refuses production, unset, and other `NODE_ENV` values.

In terminal 2, build web dependencies, then start only the web app:

```sh
pnpm turbo run build --filter="@cortex/web^..."
CORTEX_API_URL=http://127.0.0.1:4400 pnpm --filter @cortex/web dev
```

Use a fresh private browser session at
`http://localhost:3000/auth/callback?code=offline-admin-code`. The real web
callback exchanges this synthetic code at the fixture's `POST /auth/session`,
sets the existing HTTP-only `cortex_access_token` cookie, and redirects to
`/admin/organizations`. Server-side requests use `CORTEX_API_URL`; no browser
request interception or production authentication changes are involved.

1. Verify the row named **Offline QA Organization**, ID `offline-organization`.
2. Click its **Edit** button, change **Name** to `Renamed Offline Organization`,
   and click **Save**. Expect the updated name in the row.
3. Reload. Expect the updated name to remain. The fixture returns only the
   admin's own organization, matching the real API's tenant-scoped list.
4. Stop terminal 1 with Ctrl-C and restart it with the same command. Reload the
   page: expect **Offline QA Organization** again. State belongs to the fixture
   process, not the browser or a database; restarting resets all mutations.
5. To tear down, stop both terminals with Ctrl-C and close the private session
   (or visit `/auth/logout` to clear the cookie). Restart web without the
   `CORTEX_API_URL` override before using the real API again.

### Fixture contracts and extension

- `POST /auth/session`: `{ "code": "offline-admin-code" }` returns
  `{ "accessToken": "offline-admin-token" }`; invalid codes return 400.
- All supported `/api` calls require `Authorization: Bearer offline-admin-token`;
  missing/wrong tokens return 401. `GET /api/me` returns the synthetic admin
  `admin@offline.test`, organization `offline-organization`, no departments.
- `GET /api/admin/organizations` returns one record with `id`, `name`,
  `createdAt`, and `updatedAt`. Seed timestamps are `2026-01-01T00:00:00.000Z`.
- `PATCH /api/admin/organizations/offline-organization` accepts `{ "name": "…" }`,
  trims nonempty strings, and returns the updated record with deterministic
  `updatedAt` of `2026-01-02T00:00:00.000Z`. An omitted name is a no-op;
  invalid names/JSON return 400 and another organization's ID returns 403.
- Other routes/methods return an explicit 404. **Create**, Departments, Users,
  Sources, Policies, and Audit Log are not implemented in this fixture.

Extend the listener-local seed and supported-route handlers in
`apps/web/qa/fixture.ts`, then add real-HTTP tests beside it, checking the real
API DTOs and controller behavior. The fixture tests run as part of
`pnpm --filter @cortex/web test`. To run just the fixture tests from the
repository root:

```sh
node --experimental-strip-types --test "apps/web/qa/*.test.ts"
```

The fixture is explicitly started test tooling outside Next routes; nothing in
production imports it or starts it automatically. Its credentials are synthetic,
reusable local values, **not** secure sessions. Do not expose it publicly or use
it as authorization/security evidence. These tests and walkthrough do not
replace real API, authorization, PostgreSQL integration, or the real-DB QA login
fixture above.

## Current repo reality

- API, DB, and shared packages use Vitest (pnpm test, or `pnpm --filter <pkg> test`); specs are `*.spec.ts` next to source.
- Use `vi` from `vitest` for mocks; import test APIs explicitly (no globals).

## PostgreSQL retrieval integration tests

The default API suite uses a mock database client. To verify the real
`PrismaService` SQL, run `pnpm --filter @cortex/api test:postgres` against a
PostgreSQL 16 database with pgvector available. Set `DATABASE_URL`, generate the
Prisma client (`pnpm --filter db db:generate`), and apply migrations
(`pnpm --filter db db:migrate:deploy`) first. Use a dedicated test database.
The suite creates uniquely named Organization fixtures and deletes only those
fixtures after each run. CI provisions pgvector and runs this suite explicitly;
it is not skipped when the database is unavailable.
