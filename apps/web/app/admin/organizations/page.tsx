import { Suspense } from "react";
import styles from "../admin.module.css";
import { fetchOrganizations } from "./api";
import { OrgTable } from "./OrgTable";
import { CreateOrgForm } from "./OrgForm";
import type { Organization } from "./types";

export const metadata = {
  title: "Organizations — Cortex Admin",
};

async function OrgList() {
  let orgs: Organization[] = [];
  let fetchError: string | null = null;

  try {
    orgs = await fetchOrganizations();
  } catch (err) {
    fetchError =
      err instanceof Error ? err.message : "Failed to load organizations";
  }

  if (fetchError) {
    return <div role="alert">{fetchError}</div>;
  }

  return <OrgTable orgs={orgs} />;
}

export default function OrganizationsPage() {
  return (
    <main>
      <header>
        <h1>Organizations</h1>
        <p className={styles.pageDescription}>
          Tenant boundaries that scope all downstream resources.
        </p>
      </header>

      <section>
        <h2>All organizations</h2>
        <Suspense fallback={<p>Loading…</p>}>
          <OrgList />
        </Suspense>
      </section>

      <section>
        <h2>Create new organization</h2>
        <div>
          <CreateOrgForm />
        </div>
      </section>
    </main>
  );
}
