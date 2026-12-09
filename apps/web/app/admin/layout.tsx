import type { ReactNode } from "react";
import { AdminNavigation } from "./_components/AdminNavigation";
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
          <AdminNavigation />
        </div>
      </header>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
