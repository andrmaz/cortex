"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { fetchSourcesAction } from "./actions";
import { startSourceStatusPolling } from "./source-status-polling";
import type { Source } from "./types";

export function SourceTable({ sources }: { sources: Source[] }) {
  const [currentSources, setCurrentSources] = useState(sources);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  useEffect(() => {
    setCurrentSources(sources);
  }, [sources]);

  useEffect(
    () =>
      startSourceStatusPolling(
        fetchSourcesAction,
        (updatedSources) => {
          setCurrentSources(updatedSources);
          setRefreshError(null);
        },
        setRefreshError,
      ),
    [],
  );

  const refreshErrorAlert = refreshError ? (
    <p role="alert" style={errorStyle}>
      Status refresh failed: {refreshError}
    </p>
  ) : null;

  if (currentSources.length === 0) {
    return (
      <>
        <p style={{ color: "var(--admin-muted)" }}>
          No sources registered yet.
        </p>
        {refreshErrorAlert}
      </>
    );
  }

  return (
    <div
      style={{ overflowX: "auto" }}
      role="region"
      aria-label="Sources table"
      tabIndex={0}
    >
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={headerCellStyle}>Name</th>
            <th style={headerCellStyle}>Type</th>
            <th style={headerCellStyle}>Registered</th>
            <th style={headerCellStyle}>Ingestion status</th>
            <th style={headerCellStyle}>Completed chunks</th>
          </tr>
        </thead>
        <tbody>
          {currentSources.map((source) => (
            <tr key={source.id}>
              <td style={cellStyle}>{source.name}</td>
              <td style={cellStyle}>File upload</td>
              <td style={cellStyle}>
                {new Date(source.createdAt).toLocaleDateString("en-US", {
                  timeZone: "UTC",
                })}
              </td>
              <td style={cellStyle}>
                <span style={statusStyle[source.ingestionStatus]}>
                  {source.ingestionStatus}
                </span>
                {source.ingestionStatus === "failed" ? (
                  <p role="alert" style={errorStyle}>
                    {source.ingestionError ||
                      "No error details were recorded. Check the ingestion worker logs and retry the upload."}
                  </p>
                ) : null}
              </td>
              <td style={cellStyle}>{source.completedChunkCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {refreshErrorAlert}
    </div>
  );
}

const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "14px",
};

const headerCellStyle: CSSProperties = {
  padding: "10px 12px",
  borderBottom: "2px solid var(--admin-border)",
  color: "var(--admin-text)",
  textAlign: "left",
};

const cellStyle: CSSProperties = {
  padding: "12px",
  borderBottom: "1px solid var(--admin-border)",
  color: "var(--admin-text)",
};

const statusStyle: Record<Source["ingestionStatus"], CSSProperties> = {
  pending: {
    color: "var(--admin-warning)",
    fontWeight: 600,
    textTransform: "capitalize",
  },
  running: {
    color: "var(--admin-accent)",
    fontWeight: 600,
    textTransform: "capitalize",
  },
  completed: {
    color: "var(--admin-success)",
    fontWeight: 600,
    textTransform: "capitalize",
  },
  failed: {
    color: "var(--admin-danger)",
    fontWeight: 600,
    textTransform: "capitalize",
  },
};

const errorStyle: CSSProperties = {
  margin: "6px 0 0",
  color: "var(--admin-danger)",
  whiteSpace: "pre-wrap",
};
