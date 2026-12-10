import { Suspense } from "react";
import { fetchOrganizations } from "../organizations/api";
import type { Organization } from "../organizations/types";
import { OrgPicker } from "../_components/OrgPicker";
import { fetchDepartments } from "../departments/api";
import type { Department } from "../departments/types";
import { fetchUsers, fetchUserDepartments } from "./api";
import { UserTable } from "./UserTable";
import { AssignDepartmentsForm } from "./AssignDepartmentsForm";
import type { AdminUser, UserDepartmentAssignment } from "./types";

export const metadata = {
  title: "Users — Cortex Admin",
};

function ErrorBanner({ message }: { message: string }) {
  return <div role="alert">{message}</div>;
}

async function UserList({
  organizationId,
  selectedUserId,
}: {
  organizationId: string;
  selectedUserId?: string;
}) {
  let users: AdminUser[] = [];
  let fetchError: string | null = null;

  try {
    users = await fetchUsers(organizationId);
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Failed to load users";
  }

  if (fetchError) {
    return <ErrorBanner message={fetchError} />;
  }

  return (
    <UserTable
      users={users}
      organizationId={organizationId}
      selectedUserId={selectedUserId}
    />
  );
}

async function AssignmentPanel({
  organizationId,
  userId,
}: {
  organizationId: string;
  userId: string;
}) {
  let departments: Department[] = [];
  let currentAssignments: UserDepartmentAssignment[] = [];
  let fetchError: string | null = null;

  try {
    const [depts, users, assignment] = await Promise.all([
      fetchDepartments(organizationId),
      fetchUsers(organizationId),
      fetchUserDepartments(userId),
    ]);

    const userInOrg = users.some((u) => u.id === userId);
    if (!userInOrg) {
      return (
        <ErrorBanner message="Selected user does not belong to this organization." />
      );
    }

    departments = depts;
    currentAssignments = assignment.departments;
  } catch (err) {
    fetchError =
      err instanceof Error
        ? err.message
        : "Failed to load department assignment";
  }

  if (fetchError) {
    return <ErrorBanner message={fetchError} />;
  }

  return (
    <AssignDepartmentsForm
      key={userId}
      userId={userId}
      departments={departments}
      currentAssignments={currentAssignments}
    />
  );
}

interface PageProps {
  searchParams: Promise<{ orgId?: string; userId?: string }>;
}

export default async function UsersPage({ searchParams }: PageProps) {
  const { orgId, userId } = await searchParams;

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
        <h1>Users</h1>
        <p>Assign users to one or more departments within an organization.</p>
      </header>

      {orgFetchError ? (
        <ErrorBanner message={orgFetchError} />
      ) : (
        <OrgPicker
          organizations={organizations}
          selectedOrgId={orgId}
          basePath="/admin/users"
        />
      )}

      {orgId ? (
        <>
          <section>
            <h2>All users</h2>
            <Suspense fallback={<p>Loading…</p>}>
              <UserList organizationId={orgId} selectedUserId={userId} />
            </Suspense>
          </section>

          {userId && (
            <section>
              <h2>Department assignment</h2>
              <Suspense fallback={<p>Loading…</p>}>
                <AssignmentPanel organizationId={orgId} userId={userId} />
              </Suspense>
            </section>
          )}
        </>
      ) : (
        <p>Select an organization above to manage its users.</p>
      )}
    </main>
  );
}
