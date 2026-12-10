export const adminRoutes = [
  { href: "/admin/organizations", label: "Organizations" },
  { href: "/admin/departments", label: "Departments" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/sources", label: "Sources" },
  { href: "/admin/policies", label: "Policies" },
  { href: "/admin/audit-log", label: "Audit log" },
] as const;

export function getCurrentAdminRoute(pathname: string) {
  return adminRoutes.find((route) => route.href === pathname);
}
