"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./admin.module.css";
import { adminRoutes, getCurrentAdminRoute } from "./admin-navigation";

export function AdminNavigation() {
  const pathname = usePathname();
  const currentRoute = getCurrentAdminRoute(pathname);

  return (
    <div className={styles.navigation}>
      <span className={styles.brand}>Cortex</span>
      <nav className={styles.navLinks} aria-label="Admin">
        {adminRoutes.map(({ href, label }) => (
          <Link
            key={href}
            className={`${styles.navLink}${currentRoute?.href === href ? ` ${styles.activeLink}` : ""}`}
            href={href}
            aria-current={currentRoute?.href === href ? "page" : undefined}
            onFocus={(event) => {
              const nav = event.currentTarget.parentElement;
              if (nav && nav.scrollWidth > nav.clientWidth) {
                event.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
              }
            }}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
