import { Fragment, type ReactNode } from "react";
import styles from "../admin.module.css";

export function AdminTable<Row>({
  ariaLabel,
  columns,
  rows,
  getRowKey,
  renderRow,
}: {
  ariaLabel: string;
  columns: string[];
  rows: Row[];
  getRowKey: (row: Row) => string;
  renderRow: (row: Row) => ReactNode;
}) {
  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-label={ariaLabel}
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Fragment key={getRowKey(row)}>{renderRow(row)}</Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
