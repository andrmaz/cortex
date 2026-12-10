"use client";

import { useRouter } from "next/navigation";
import type { Organization } from "../organizations/types";
import styles from "../admin.module.css";

interface OrgPickerProps {
  organizations: Organization[];
  selectedOrgId?: string;
  /** Base path to navigate to on selection, e.g. "/admin/departments". */
  basePath: string;
}

/**
 * Organization selector shared by department and user-assignment admin
 * pages. Navigates via the `orgId` search param so the selection survives
 * a page reload and can be linked to directly.
 */
export function OrgPicker({
  organizations,
  selectedOrgId,
  basePath,
}: OrgPickerProps) {
  const router = useRouter();

  return (
    <div className={styles.orgPicker}>
      <label htmlFor="org-picker">Organization</label>
      <select
        id="org-picker"
        value={selectedOrgId ?? ""}
        onChange={(e) => {
          const orgId = e.target.value;
          router.push(orgId ? `${basePath}?orgId=${orgId}` : basePath);
        }}
      >
        <option value="">Select an organization…</option>
        {organizations.map((org) => (
          <option key={org.id} value={org.id}>
            {org.name}
          </option>
        ))}
      </select>
    </div>
  );
}
