"use client";

import { useState } from "react";
import Link from "next/link";
import type { Organization } from "./types";
import { EditOrgForm } from "./OrgForm";
import styles from "../admin.module.css";

interface OrgTableProps {
  orgs: Organization[];
}

export function OrgTable({ orgs }: OrgTableProps) {
  const [editingId, setEditingId] = useState<string | null>(null);

  if (orgs.length === 0) {
    return <p>No organizations yet. Create one below.</p>;
  }

  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-label="Organizations table"
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>ID</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {orgs.map((org) => (
            <tr key={org.id}>
              {editingId === org.id ? (
                <td colSpan={4}>
                  <EditOrgForm org={org} onDone={() => setEditingId(null)} />
                </td>
              ) : (
                <>
                  <td>
                    <strong>{org.name}</strong>
                  </td>
                  <td>
                    <code>{org.id}</code>
                  </td>
                  <td>{new Date(org.createdAt).toLocaleDateString()}</td>
                  <td className={styles.tableActions}>
                    <button
                      type="button"
                      onClick={() => setEditingId(org.id)}
                      data-variant="secondary"
                    >
                      Edit
                    </button>
                    <Link href={`/admin/departments?orgId=${org.id}`}>
                      Departments
                    </Link>
                    <Link href={`/admin/users?orgId=${org.id}`}>Users</Link>
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
