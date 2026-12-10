"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { FocusEvent } from "react";
import styles from "./admin.module.css";
import { adminRoutes, getCurrentAdminRoute } from "./admin-navigation";

function AdminNavigationLink({
  href,
  label,
  isCurrent,
}: {
  href: string;
  label: string;
  isCurrent: boolean;
}) {
  return (
    <Link
      className={`${styles.navLink}${isCurrent ? ` ${styles.activeLink}` : ""}`}
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      onFocus={scrollNavLinkIntoView}
    >
      {label}
    </Link>
  );
}

function scrollNavLinkIntoView(event: FocusEvent<HTMLAnchorElement>) {
  const nav = event.currentTarget.parentElement;
  if (nav && nav.scrollWidth > nav.clientWidth) {
    event.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
  }
}

export function AdminNavigation() {
  const pathname = usePathname();
  const currentRoute = getCurrentAdminRoute(pathname);

  return (
    <div className={styles.navigation}>
      <span className={styles.brand}>Cortex</span>
      <nav className={styles.navLinks} aria-label="Admin">
        {adminRoutes.map(({ href, label }) => (
          <AdminNavigationLink
            key={href}
            href={href}
            label={label}
            isCurrent={currentRoute?.href === href}
          />
        ))}
      </nav>
    </div>
  );
}
