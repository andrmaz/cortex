import type { Department } from "./types";
import styles from "../admin.module.css";

interface DeptTableProps {
  departments: Department[];
}

export function DeptTable({ departments }: DeptTableProps) {
  if (departments.length === 0) {
    return <p>No departments yet. Create one below.</p>;
  }

  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-label="Departments table"
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>ID</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {departments.map((dept) => (
            <tr key={dept.id}>
              <td>
                <strong>{dept.name}</strong>
              </td>
              <td>
                <code>{dept.id}</code>
              </td>
              <td>{new Date(dept.createdAt).toLocaleDateString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
