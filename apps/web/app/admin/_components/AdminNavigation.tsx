"use client";

import { usePathname } from "next/navigation";
import styles from "../admin.module.css";

const routes = [
  { href: "/admin/organizations", label: "Organizations" },
  { href: "/admin/departments", label: "Departments" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/sources", label: "Sources" },
  { href: "/admin/policies", label: "Policies" },
  { href: "/admin/audit-log", label: "Audit log" },
] as const;

export function AdminNavigation() {
  const pathname = usePathname();

  return (
    <nav aria-label="Admin" className={styles.nav}>
      {routes.map(({ href, label }) => (
        <a
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
