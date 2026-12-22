# Security

## Sensitive data

- Never commit secrets (`.env*`, tokens, private keys).
- Treat organization-scoped query/context/audit data as sensitive by default.

## Isolation and access

- Preserve organization isolation across API retrieval, policy evaluation, and audit reads/writes.
- Avoid exposing sensitive payloads in browser logs or debug output.

## Database safety

- Do not run destructive Prisma/database operations without explicit user approval.
- Keep policy-deny/redaction behavior auditable when touching API/DB logic.

## Google Workspace onboarding

A trusted deployment operator controls membership registration. Before enabling
the new sign-in checks, verify each Workspace domain with its owner and map
every existing Organization that needs access. Check stored Google subjects
and email addresses against Workspace records, including any renamed accounts.
Unregistered Users lose access on their next sign-in. Existing Session Tokens
retain their original claims until expiry.

1. For a new Organization, run the following in a privileged SQL session on
   the migrated Cortex database. Save the returned ID. For an existing
   Organization, use its current ID and leave its display name unchanged.

   ```sql
   INSERT INTO organizations (id, name, "updatedAt")
   VALUES (gen_random_uuid()::text, 'Example Company', CURRENT_TIMESTAMP)
   RETURNING id;
   ```

2. Set `GOOGLE_WORKSPACE_ORGANIZATIONS=example.org=<organization-id>,example.net=<other-id>`
   in the API deployment and operator environment. Replace the placeholders
   and omit unused entries. Use comma-separated pairs without spaces, one
   domain per ID and one ID per domain. An empty, malformed or duplicate
   registration list denies all Google sign-ins. Apply the same configuration
   to all replicas and restart them. Keep the existing Google OAuth client,
   callback URL, web URL and JWT secret configured.
3. Have the designated person sign in with Google at `/auth/login`. Confirm the
   new member's `organization_id`, `google_sub`, `email` and `role` in the
   `users` table against the intended Workspace identity. Members cannot
   open Admin pages. Treat these identifiers as sensitive.
4. From a private operator shell with the repository dependencies, generated
   Prisma client, the same registration list and the correct `DATABASE_URL`,
   supply the exact persisted values via private environment variables.
   Avoid recording identifiers in command arguments or build logs.

   ```sh
   BOOTSTRAP_ORG_ID="$ORG_ID" BOOTSTRAP_DOMAIN=example.org \
     BOOTSTRAP_GOOGLE_SUB="$GOOGLE_SUB" BOOTSTRAP_EMAIL="$EMAIL" \
     pnpm --filter @cortex/api bootstrap:admin
   ```

   The command locks the Organization while checking the member and promoting
   the first Admin. Retrying for that Admin is safe. A different candidate
   cannot be promoted once an Admin exists.

5. Sign out and sign in again to issue a fresh Session Token. Verify that
   `/admin/organizations` shows the expected Organization.

On every sign-in, require a Google subject, verified email and Google-provided
`hd` matching both the email domain and a registered domain, ignoring case.
Reject consumer accounts, aliases, wildcards, identity collisions, missing
Organizations and mismatches with the stored Organization or email. Investigate
renames and collisions before correcting records. Never link accounts by
email. The development login fixture is separate and cannot bootstrap a
Workspace.
