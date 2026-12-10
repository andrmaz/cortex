import Link from "next/link";
import type { AdminUser } from "./types";
import styles from "../admin.module.css";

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
    return <p>No users in this organization yet.</p>;
  }

  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-label="Users table"
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            <th>Email</th>
            <th>Role</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr
              key={user.id}
              data-selected={user.id === selectedUserId ? "true" : undefined}
            >
              <td>{user.email}</td>
              <td>
                <span className={styles.roleBadge}>{user.role}</span>
              </td>
              <td>
                <Link
                  href={`/admin/users?orgId=${organizationId}&userId=${user.id}`}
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
