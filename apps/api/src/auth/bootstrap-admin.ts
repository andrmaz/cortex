import { Client } from "pg";
import type { GoogleIdentity } from "./auth.types";
import { registeredOrganization } from "./workspace";

interface Candidate extends GoogleIdentity {
  organizationId: string;
}

/** Privileged standalone command. Never exposed through an API route. */
export async function bootstrapAdmin(candidate: Candidate): Promise<void> {
  const { organizationId, googleSub, email } = candidate;
  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString || registeredOrganization(candidate) !== organizationId)
    throw new Error("Invalid bootstrap configuration");

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    // Serialize operators per Organization. The following statement takes a fresh
    // snapshot after the previous bootstrap commits and releases this lock.
    const organization = await client.query(
      "SELECT id FROM organizations WHERE id=$1 FOR UPDATE",
      [organizationId],
    );
    if (!organization.rowCount) throw new Error("Unknown Organization");

    const identity = [organizationId, googleSub, email];
    const result = await client.query<{ role: string }>(
      `SELECT role FROM users WHERE organization_id=$1 AND google_sub=$2 AND email=$3 FOR UPDATE`,
      identity,
    );
    const role = result.rows[0]?.role;
    if (role !== "admin") {
      if (role !== "member") throw new Error("Expected an existing member");
      const promotion = await client.query(
        `UPDATE users SET role='admin', "updatedAt"=CURRENT_TIMESTAMP
 WHERE organization_id=$1 AND google_sub=$2 AND email=$3 AND role='member'
 AND NOT EXISTS (SELECT 1 FROM users WHERE organization_id=$1 AND role='admin')`,
        identity,
      );
      if (!promotion.rowCount)
        throw new Error("Organization already has an Admin");
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  bootstrapAdmin({
    organizationId: process.env["BOOTSTRAP_ORG_ID"] ?? "",
    hostedDomain: process.env["BOOTSTRAP_DOMAIN"] ?? "",
    googleSub: process.env["BOOTSTRAP_GOOGLE_SUB"] ?? "",
    email: process.env["BOOTSTRAP_EMAIL"] ?? "",
  })
    .then(() => {
      console.log("Admin verified. Sign in again for a fresh session.");
    })
    .catch(() => {
      console.error(
        "Bootstrap refused. Check database, Workspace registration, member identity and existing Admins.",
      );
      process.exitCode = 1;
    });
}
