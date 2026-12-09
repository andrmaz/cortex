import type { CSSProperties } from "react";
import Link from "next/link";
import type { AdminUser } from "./types";

interface UserTableProps {
  users: AdminUser[];
  organizationId: string;
  selectedUserId?: string;
}

export function UserTable({
  users,
  organizationId,
  selectedUserId,
}: UserTableProps) {
  if (users.length === 0) {
    return (
      <p style={{ color: "var(--admin-muted)", fontStyle: "italic" }}>
        No users in this organization yet.
      </p>
    );
  }

  return (
    <div
      style={{ overflowX: "auto" }}
      role="region"
      aria-label="Users table"
      tabIndex={0}
    >
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Email</th>
            <th style={thStyle}>Role</th>
            <th style={thStyle}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr
              key={user.id}
              style={
                user.id === selectedUserId
                  ? { background: "var(--admin-hover)" }
                  : undefined
              }
            >
              <td style={tdStyle}>{user.email}</td>
              <td style={tdStyle}>{user.role}</td>
              <td style={tdStyle}>
                <Link
                  href={`/admin/users?orgId=${organizationId}&userId=${user.id}`}
                  style={linkBtnStyle}
                >
                  {user.id === selectedUserId
                    ? "Editing…"
                    : "Assign departments"}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "14px",
};

const thStyle: CSSProperties = {
  textAlign: "left",
  padding: "10px 12px",
  background: "var(--admin-hover)",
  borderBottom: "1px solid var(--admin-border)",
  fontWeight: 600,
  color: "var(--admin-text)",
};

const tdStyle: CSSProperties = {
  padding: "12px",
  borderBottom: "1px solid var(--admin-border)",
  verticalAlign: "top",
};

const linkBtnStyle: CSSProperties = {
  padding: "4px 10px",
  background: "transparent",
  color: "var(--admin-accent)",
  border: "1px solid var(--admin-accent)",
  borderRadius: "4px",
  fontSize: "13px",
  textDecoration: "none",
};
