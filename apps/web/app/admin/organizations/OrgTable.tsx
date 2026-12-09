"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import type { Organization } from "./types";
import { EditOrgForm } from "./OrgForm";

interface OrgTableProps {
  orgs: Organization[];
}

export function OrgTable({ orgs }: OrgTableProps) {
  const [editingId, setEditingId] = useState<string | null>(null);

  if (orgs.length === 0) {
    return (
      <p style={{ color: "var(--admin-muted)", fontStyle: "italic" }}>
        No organizations yet. Create one below.
      </p>
    );
  }

  return (
    <div
      style={{ overflowX: "auto" }}
      role="region"
      aria-label="Organizations table"
      tabIndex={0}
    >
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Name</th>
            <th style={thStyle}>ID</th>
            <th style={thStyle}>Created</th>
            <th style={thStyle}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {orgs.map((org) => (
            <tr key={org.id}>
              {editingId === org.id ? (
                <td colSpan={4} style={tdStyle}>
                  <EditOrgForm org={org} onDone={() => setEditingId(null)} />
                </td>
              ) : (
                <>
                  <td style={tdStyle}>
                    <span style={{ fontWeight: 600 }}>{org.name}</span>
                  </td>
                  <td
                    style={{
                      ...tdStyle,
                      fontFamily: "monospace",
                      fontSize: "12px",
                      color: "var(--admin-muted)",
                    }}
                  >
                    {org.id}
                  </td>
                  <td
                    style={{
                      ...tdStyle,
                      color: "var(--admin-muted)",
                      fontSize: "13px",
                    }}
                  >
                    {new Date(org.createdAt).toLocaleDateString()}
                  </td>
                  <td style={{ ...tdStyle, display: "flex", gap: "8px" }}>
                    <button
                      onClick={() => setEditingId(org.id)}
                      style={editBtnStyle}
                    >
                      Edit
                    </button>
                    <Link
                      href={`/admin/departments?orgId=${org.id}`}
                      style={linkBtnStyle}
                    >
                      Departments
                    </Link>
                    <Link
                      href={`/admin/users?orgId=${org.id}`}
                      style={linkBtnStyle}
                    >
                      Users
                    </Link>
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

const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "14px",
};

const thStyle: CSSProperties = {
  textAlign: "left",
  padding: "10px 12px",
  background: "var(--admin-hover)",
  borderBottom: "1px solid var(--admin-border)",
  fontWeight: 600,
  color: "var(--admin-text)",
};

const tdStyle: CSSProperties = {
  padding: "12px",
  borderBottom: "1px solid var(--admin-border)",
  verticalAlign: "top",
};

const editBtnStyle: CSSProperties = {
  padding: "4px 10px",
  background: "transparent",
  color: "var(--admin-accent)",
  border: "1px solid var(--admin-accent)",
  borderRadius: "4px",
  fontSize: "13px",
  cursor: "pointer",
};

const linkBtnStyle: CSSProperties = {
  padding: "4px 10px",
  background: "transparent",
  color: "var(--admin-text)",
  border: "1px solid var(--admin-border)",
  borderRadius: "4px",
  fontSize: "13px",
  textDecoration: "none",
  whiteSpace: "nowrap",
};
