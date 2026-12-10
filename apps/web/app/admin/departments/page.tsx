import { Suspense } from "react";
import { fetchOrganizations } from "../organizations/api";
import type { Organization } from "../organizations/types";
import { OrgPicker } from "../_components/OrgPicker";
import { fetchDepartments } from "./api";
import { DeptTable } from "./DeptTable";
import { CreateDeptForm } from "./DeptForm";
import type { Department } from "./types";

export const metadata = {
  title: "Departments — Cortex Admin",
};

function ErrorBanner({ message }: { message: string }) {
  return <div role="alert">{message}</div>;
}

async function DeptList({ organizationId }: { organizationId: string }) {
  let departments: Department[] = [];
  let fetchError: string | null = null;

  try {
    departments = await fetchDepartments(organizationId);
  } catch (err) {
    fetchError =
      err instanceof Error ? err.message : "Failed to load departments";
  }

  if (fetchError) {
    return <ErrorBanner message={fetchError} />;
  }

  return <DeptTable departments={departments} />;
}

interface PageProps {
  searchParams: Promise<{ orgId?: string }>;
}

export default async function DepartmentsPage({ searchParams }: PageProps) {
  const { orgId } = await searchParams;

  let organizations: Organization[] = [];
  let orgFetchError: string | null = null;
  try {
    organizations = await fetchOrganizations();
  } catch (err) {
    orgFetchError =
      err instanceof Error ? err.message : "Failed to load organizations";
  }

  return (
    <main>
      <header>
        <h1>Departments</h1>
        <p>
          Policy scopes that group users by function within an organization.
        </p>
      </header>

      {orgFetchError ? (
        <ErrorBanner message={orgFetchError} />
      ) : (
        <OrgPicker
          organizations={organizations}
          selectedOrgId={orgId}
          basePath="/admin/departments"
        />
      )}

      {orgId ? (
        <>
          <section>
            <h2>All departments</h2>
            <Suspense fallback={<p>Loading…</p>}>
              <DeptList organizationId={orgId} />
            </Suspense>
          </section>

          <section>
            <h2>Create new department</h2>
            <CreateDeptForm organizationId={orgId} />
          </section>
        </>
      ) : (
        <p>Select an organization above to manage its departments.</p>
      )}
    </main>
  );
}
