# Web Guidance (`apps/web`)

## Context

- Next.js Admin Web control plane for Cortex.
- Core journeys: auth, organizations, users/departments, sources, policies, audit logs.
- Current implementation map: [Cortex architecture diagrams](../architecture.md); consult it when changing routes, authentication, or API boundaries.

## Implementation rules

- Prefer server-first patterns where appropriate.
- Keep page-level components focused.
- Move truly reusable UI into shared packages.
- Keep admin interactions explicit with clear validation and error states.

## Verification focus

- Verify role/scoping-sensitive UI flows.
- Document manual verification for changed screens when automated coverage is absent.

## Development agent guidance

`apps/web/next.config.js` sets the supported Next.js
[`agentRules: false`](https://nextjs.org/docs/app/api-reference/config/next-config-js/agentRules)
option so `next dev` does not append generated instructions to our tracked
`apps/web/AGENTS.md`. Keep the repository guidance; consult version-matched Next.js
documentation in `apps/web/node_modules/next/dist/docs/` when working on framework
behavior. Disabling agent rules also removes an existing `nextjs-agent-rules`
managed block on startup, preserving other content.

To verify after changing Next.js or its configuration, use a clean worktree with
dependencies installed:

1. Run `COPILOT_MODEL=verification pnpm --filter @cortex/web dev` from the root.
   Wait for startup to finish, then stop it.
2. Check `git diff -- apps/web/AGENTS.md` is empty and the existing guidance is
   intact. Repeat the startup and check.
3. In a disposable worktree, add an intentional guidance edit and repeat startup.
   Confirm that exact edit remains visible in `git diff`; do not use index flags,
   ignore rules, or resets to hide changes.
