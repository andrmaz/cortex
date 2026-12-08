import { Suspense, type CSSProperties } from "react";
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
    return (
      <div
        role="alert"
        style={{
          padding: "12px 16px",
          background: "var(--admin-danger-bg)",
          border: "1px solid var(--admin-border)",
          borderRadius: "6px",
          color: "var(--admin-danger)",
        }}
      >
        {fetchError}
      </div>
    );
  }

  return <OrgTable orgs={orgs} />;
}

export default function OrganizationsPage() {
  return (
    <div style={pageStyle}>
      <header style={headerStyle}>
        <h1 style={{ margin: 0, fontSize: "24px" }}>Organizations</h1>
        <p
          style={{
            margin: "4px 0 0",
            color: "var(--admin-muted)",
            fontSize: "14px",
          }}
        >
          Tenant boundaries that scope all downstream resources.
        </p>
      </header>

      <section style={sectionStyle}>
        <h2 style={sectionTitleStyle}>All organizations</h2>
        <Suspense fallback={<p>Loading…</p>}>
          <OrgList />
        </Suspense>
      </section>

      <section style={sectionStyle}>
        <h2 style={sectionTitleStyle}>Create new organization</h2>
        <div style={{ maxWidth: "480px" }}>
          <CreateOrgForm />
        </div>
      </section>
    </div>
  );
}

const pageStyle: CSSProperties = {
  maxWidth: "900px",
  margin: "0 auto",
  padding: "32px 24px",
  fontFamily: "system-ui, -apple-system, sans-serif",
};

const headerStyle: CSSProperties = {
  marginBottom: "32px",
  paddingBottom: "20px",
  borderBottom: "1px solid var(--admin-border)",
};

const sectionStyle: CSSProperties = {
  marginBottom: "40px",
};

const sectionTitleStyle: CSSProperties = {
  fontSize: "16px",
  fontWeight: 600,
  color: "var(--admin-text)",
  marginBottom: "16px",
};
