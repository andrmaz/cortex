import type { ReactNode } from "react";
import { AdminAccessError, requireAdminAccess } from "./_lib/admin-auth";
import styles from "./admin.module.css";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  try {
    await requireAdminAccess();
  } catch (err) {
    if (err instanceof AdminAccessError) {
      return (
        <div className={styles.shell}>
          <div className={styles.gate}>
            <h1>Admin access required</h1>
            <p>{err.message}</p>
            <a href="/auth/login">Sign in with Google</a>
          </div>
        </div>
      );
    }
    throw err;
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.brand}>
            Cortex <span>Admin</span>
          </span>
          <nav aria-label="Admin" className={styles.nav}>
            <a href="/admin/organizations">Organizations</a>
            <a href="/admin/departments">Departments</a>
            <a href="/admin/users">Users</a>
            <a href="/admin/sources">Sources</a>
            <a href="/admin/policies">Policies</a>
            <a href="/admin/audit-log">Audit log</a>
          </nav>
        </div>
      </header>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
