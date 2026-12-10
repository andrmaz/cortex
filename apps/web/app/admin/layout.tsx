import type { ReactNode } from "react";
import { AdminAccessError, requireAdminAccess } from "./_lib/admin-auth";
import { AdminNavigation } from "./AdminNavigation";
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
        <main className={styles.adminShell}>
          <section className={styles.accessGate}>
            <h1>Admin access required</h1>
            <p>{err.message}</p>
            <p className={styles.accessGateAction}>
              <a href="/auth/login">Sign in with Google</a>
            </p>
          </section>
        </main>
      );
    }
    throw err;
  }

  return (
    <div className={styles.adminShell}>
      <AdminNavigation />
      <div className={styles.content}>{children}</div>
    </div>
  );
}
