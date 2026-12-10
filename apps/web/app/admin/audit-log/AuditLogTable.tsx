import type { AuditLogEntry } from "./types";
import styles from "../admin.module.css";

export function AuditLogTable({ entries }: { entries: AuditLogEntry[] }) {
  if (entries.length === 0) {
    return <p>No audit entries match these filters.</p>;
  }

  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-label="Audit log table"
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Actor</th>
            <th>Department</th>
            <th>Query</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <AuditLogRow key={entry.id} entry={entry} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AuditLogRow({ entry }: { entry: AuditLogEntry }) {
  return (
    <tr>
      <td>{formatTime(entry.createdAt)}</td>
      <td>{entry.actor.email}</td>
      <td>{formatDepartment(entry.department)}</td>
      <td>{entry.query}</td>
      <td>
        <details>
          <summary>View</summary>
          <dl>
            <dt>Organization</dt>
            <dd>{entry.organizationId}</dd>
            <dt>Latency</dt>
            <dd>{formatLatency(entry.latencyMs)}</dd>
          </dl>
          <h3>Policy decision</h3>
          <pre tabIndex={0}>{formatDecision(entry.policyDecision)}</pre>
          <h3>Context bundle ({entry.citations.length})</h3>
          <Citations citations={entry.citations} />
        </details>
      </td>
    </tr>
  );
}

function Citations({ citations }: { citations: AuditLogEntry["citations"] }) {
  if (citations.length === 0) {
    return <p>No chunks returned.</p>;
  }
  return (
    <ul>
      {citations.map((c) => (
        <li key={c.chunkId}>
          chunk {c.chunkId} · document {c.documentId} · source {c.sourceId} ·
          score {c.score.toFixed(3)}
        </li>
      ))}
    </ul>
  );
}

function formatDepartment(department: AuditLogEntry["department"]): string {
  return department ? (department.name ?? department.id) : "—";
}

function formatLatency(latencyMs: number | null): string {
  return latencyMs === null ? "—" : `${latencyMs} ms`;
}

function formatDecision(decision: AuditLogEntry["policyDecision"]): string {
  return decision === null
    ? "No decision recorded"
    : JSON.stringify(decision, null, 2);
}

function formatTime(iso: string): string {
  return new Date(iso).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}
