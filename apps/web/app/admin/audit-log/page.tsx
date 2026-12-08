import { Suspense, type CSSProperties } from "react";
import Link from "next/link";
import { fetchOrganizations } from "../organizations/api";
import type { Organization } from "../organizations/types";
import { OrgPicker } from "../_components/OrgPicker";
import { fetchDepartments } from "../departments/api";
import { fetchUsers } from "../users/api";
import { fetchAuditLog } from "./api";
import { buildAuditLogQuery, toUtcIso } from "./audit-log-query";
import { AuditLogFilters } from "./AuditLogFilters";
import { AuditLogTable } from "./AuditLogTable";
import type {
  AuditLogFilterValues,
  AuditLogPage as AuditLogPageData,
} from "./types";

export const metadata = {
  title: "Audit log â€” Cortex Admin",
};

function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" style={errorBannerStyle}>
      {message}
    </div>
  );
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function OlderEntriesLink({
  organizationId,
  filters,
  nextCursor,
}: {
  organizationId: string;
  filters: AuditLogFilterValues;
  nextCursor: string | null;
}) {
  if (!nextCursor) return null;
  const query = buildAuditLogQuery({
    orgId: organizationId,
    from: filters.from,
    to: filters.to,
    userId: filters.userId,
    departmentId: filters.departmentId,
    cursor: nextCursor,
  });
  return (
    <p style={{ marginTop: "16px" }}>
      <Link href={`/admin/audit-log${query}`}>Older entries â†’</Link>
    </p>
  );
}

async function loadOrganizations(): Promise<{
  organizations: Organization[];
  error: string | null;
}> {
  try {
    return { organizations: await fetchOrganizations(), error: null };
  } catch (err) {
    return {
      organizations: [],
      error: errorMessage(err, "Failed to load organizations"),
    };
  }
}

async function loadAuditLog(
  organizationId: string,
  filters: AuditLogFilterValues,
): Promise<{ page: AuditLogPageData | null; error: string | null }> {
  try {
    return { page: await fetchAuditLog(organizationId, filters), error: null };
  } catch (err) {
    return { page: null, error: errorMessage(err, "Failed to load audit log") };
  }
}

async function AuditLogView({
  organizationId,
  filters,
}: {
  organizationId: string;
  filters: AuditLogFilterValues;
}) {
  try {
    const [log, users, departments] = await Promise.all([
      loadAuditLog(organizationId, filters),
      fetchUsers(organizationId),
      fetchDepartments(organizationId),
    ]);

    return (
      <>
        <AuditLogFilters
          organizationId={organizationId}
          users={users}
          departments={departments}
          values={filters}
        />
        {log.error && <ErrorBanner message={log.error} />}
        {log.page && (
          <>
            <AuditLogTable entries={log.page.items} />
            <OlderEntriesLink
              organizationId={organizationId}
              filters={filters}
              nextCursor={log.page.nextCursor}
            />
          </>
        )}
      </>
    );
  } catch (err) {
    return (
      <ErrorBanner message={errorMessage(err, "Failed to load audit log")} />
    );
  }
}

interface PageProps {
  searchParams: Promise<{
    orgId?: string;
    from?: string;
    to?: string;
    userId?: string;
    departmentId?: string;
    cursor?: string;
  }>;
}

export default async function AuditLogPage({ searchParams }: PageProps) {
  const { orgId, from, to, userId, departmentId, cursor } = await searchParams;

  const { organizations, error: orgFetchError } = await loadOrganizations();

  const filters: AuditLogFilterValues = {
    from: toUtcIso(from),
    to: toUtcIso(to),
    userId,
    departmentId,
    cursor,
  };

  return (
    <div style={pageStyle}>
      <header style={headerStyle}>
        <h1 style={{ margin: 0, fontSize: "24px" }}>Audit log</h1>
        <p
          style={{
            margin: "4px 0 0",
            color: "var(--admin-muted)",
            fontSize: "14px",
          }}
        >
          Read-only history of context queries, policy decisions and the chunks
          returned.
        </p>
      </header>

      {orgFetchError ? (
        <ErrorBanner message={orgFetchError} />
      ) : (
        <OrgPicker
          organizations={organizations}
          selectedOrgId={orgId}
          basePath="/admin/audit-log"
        />
      )}

      {orgId ? (
        <Suspense fallback={<p>Loadingâ€¦</p>}>
          <AuditLogView organizationId={orgId} filters={filters} />
        </Suspense>
      ) : (
        <p style={{ color: "var(--admin-muted)" }}>
          Select an organization above to view its audit log.
        </p>
      )}
    </div>
  );
}

const pageStyle: CSSProperties = {
  maxWidth: "1100px",
  margin: "0 auto",
  padding: "32px 24px",
  fontFamily: "system-ui, -apple-system, sans-serif",
};

const headerStyle: CSSProperties = {
  marginBottom: "32px",
  paddingBottom: "20px",
  borderBottom: "1px solid var(--admin-border)",
};

const errorBannerStyle: CSSProperties = {
  padding: "12px 16px",
  background: "var(--admin-danger-bg)",
  border: "1px solid var(--admin-border)",
  borderRadius: "6px",
  color: "var(--admin-danger)",
  marginBottom: "24px",
};
