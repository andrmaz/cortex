"use client";

import { useEffect, useState } from "react";
import { fetchSourcesAction } from "./actions";
import { startSourceStatusPolling } from "./source-status-polling";
import type { Source } from "./types";
import { AdminTable } from "../_components/AdminTable";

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
    <p role="alert">Status refresh failed: {refreshError}</p>
  ) : null;

  if (currentSources.length === 0) {
    return (
      <>
        <p>No sources registered yet.</p>
        {refreshErrorAlert}
      </>
    );
  }

  return (
    <>
      <AdminTable
        ariaLabel="Sources table"
        columns={[
          "Name",
          "Type",
          "Registered",
          "Ingestion status",
          "Completed chunks",
        ]}
        rows={currentSources}
        getRowKey={(source) => source.id}
        renderRow={(source) => (
          <tr>
            <td>{source.name}</td>
            <td>File upload</td>
            <td>
              {new Date(source.createdAt).toLocaleDateString("en-US", {
                timeZone: "UTC",
              })}
            </td>
            <td>
              <span data-status={source.ingestionStatus}>
                {source.ingestionStatus}
              </span>
              {source.ingestionStatus === "failed" ? (
                <p role="alert">
                  {source.ingestionError ||
                    "No error details were recorded. Check the ingestion worker logs and retry the upload."}
                </p>
              ) : null}
            </td>
            <td>{source.completedChunkCount}</td>
          </tr>
        )}
      />
      {refreshErrorAlert}
    </>
  );
}
