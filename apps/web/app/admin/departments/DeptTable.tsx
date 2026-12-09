import type { CSSProperties } from "react";
import type { Department } from "./types";

interface DeptTableProps {
  departments: Department[];
}

export function DeptTable({ departments }: DeptTableProps) {
  if (departments.length === 0) {
    return (
      <p style={{ color: "var(--admin-muted)", fontStyle: "italic" }}>
        No departments yet. Create one below.
      </p>
    );
  }

  return (
    <div
      style={{ overflowX: "auto" }}
      role="region"
      aria-label="Departments table"
      tabIndex={0}
    >
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Name</th>
            <th style={thStyle}>ID</th>
            <th style={thStyle}>Created</th>
          </tr>
        </thead>
        <tbody>
          {departments.map((dept) => (
            <tr key={dept.id}>
              <td style={tdStyle}>
                <span style={{ fontWeight: 600 }}>{dept.name}</span>
              </td>
              <td
                style={{
                  ...tdStyle,
                  fontFamily: "monospace",
                  fontSize: "12px",
                  color: "var(--admin-muted)",
                }}
              >
                {dept.id}
              </td>
              <td
                style={{
                  ...tdStyle,
                  color: "var(--admin-muted)",
                  fontSize: "13px",
                }}
              >
                {new Date(dept.createdAt).toLocaleDateString()}
              </td>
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
