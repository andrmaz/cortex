# Cortex

A TypeScript monorepo for an MCP-first context, policy, and audit platform.

## Getting Started

### Prerequisites

- Node.js >= 22.12
- pnpm 9.x
- Docker (for local development with PostgreSQL and Redis)

### Installation

```sh
# Install dependencies
pnpm install

# Generate Prisma client (requires DATABASE_URL)
DATABASE_URL="postgresql://cortex:cortex@localhost:5432/cortex" pnpm --filter db db:generate
```

### Development

Start the development environment:

```sh
# Start PostgreSQL and Redis
docker-compose up -d

# Run all apps in development mode
pnpm dev
```

### Langfuse tracing (optional)

With `EMBEDDING_PROVIDER=openai` and `OPENAI_API_KEY` configured, set
`LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY`, and `LANGFUSE_SECRET_KEY` in the API
process environment, then restart the API. `pnpm dev` forwards these variables to
the API; copying `.env.example` alone does not load them. Use the base URL for
your Langfuse Cloud region or self-hosted Langfuse v4.59+ deployment. Use HTTPS,
except for a local loopback instance. Keep keys out of source control.

Ingest a test document or run a retrieval query, then look for `embed-texts` in
your Langfuse project's **Tracing** view. Each trace groups one embedding
operation and its OpenAI batches, with timings, model, counts, reported token
usage, and sanitized failure status. Cortex does not export document text,
queries, embedding vectors, organization or user identifiers, or provider
error bodies. No traces are sent in deterministic mode or without complete
Langfuse configuration.

## Project Structure

### Apps

- `apps/web` - Admin Web (Next.js)
- `apps/docs` - Documentation site (Next.js)
- `apps/api` - API + MCP entrypoint (NestJS)

### Packages

- `packages/db` - Prisma schema and database client
- `packages/ui` - Shared React component library (`@cortex/ui`)
- `packages/shared` - Shared types and utilities (`@cortex/shared`)
- `packages/typescript-config` - TypeScript configurations (`@cortex/typescript-config`)

## Architecture

- [Cortex system and Admin Web diagrams](docs/architecture.md)
- [Architecture decision records](docs/adr/)

## Commands

```sh
# Install dependencies
pnpm install

# Build all workspaces
pnpm build

# Type-check all workspaces
pnpm check-types

# Lint all workspaces
pnpm lint

# Format code
pnpm format

# Run dev servers
pnpm dev
```

### Database Commands

```sh
# Generate Prisma client
pnpm --filter db db:generate

# Validate Prisma schema
pnpm --filter db db:validate

# Create a new migration
pnpm --filter db db:migrate

# Apply pending migrations (production)
pnpm --filter db db:migrate:deploy
```

## Docker Services

The `docker-compose.yml` provides:

- **PostgreSQL 16** - Available at `localhost:5432` (user: `cortex`, password: `cortex`, database: `cortex`)
- **Redis 7** - Available at `localhost:6379`

Start services:

```sh
docker-compose up -d
```

Stop services:

```sh
docker-compose down
```

## Tech Stack

- **Package Manager**: pnpm (workspace monorepo)
- **Task Runner**: Turborepo
- **Language**: TypeScript
- **Web Framework**: Next.js 16
- **API Framework**: NestJS
- **Database**: PostgreSQL with Prisma ORM
- **Cache**: Redis
- **Linting**: Oxlint
- **Formatting**: Prettier

## License

ISC
