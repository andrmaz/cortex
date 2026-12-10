"use client";

import { useActionState, useRef } from "react";
import {
  createSourceAction,
  uploadDocumentAction,
  type SourceActionState,
} from "./actions";
import type { Source } from "./types";
import styles from "../admin.module.css";

const initialState: SourceActionState = {};

export function CreateSourceForm() {
  const formRef = useRef<HTMLFormElement>(null);

  const submit = async (
    _previous: SourceActionState,
    formData: FormData,
  ): Promise<SourceActionState> => {
    const result = await createSourceAction(formData);
    if (!result.error) {
      formRef.current?.reset();
    }
    return result;
  };

  const [state, action, isPending] = useActionState(submit, initialState);

  return (
    <form ref={formRef} action={action}>
      <div>
        <label htmlFor="source-name">Source name</label>
        <input
          id="source-name"
          name="name"
          type="text"
          required
          disabled={isPending}
          placeholder="e.g. Employee handbook"
        />
      </div>
      <div>
        <span className={styles.fieldLabel}>Type</span>
        <span className={styles.readOnlyValue}>File upload</span>
      </div>
      <Status state={state} />
      <button type="submit" disabled={isPending}>
        {isPending ? "Registering…" : "Register source"}
      </button>
    </form>
  );
}

export function UploadDocumentForm({ sources }: { sources: Source[] }) {
  const formRef = useRef<HTMLFormElement>(null);

  const submit = async (
    _previous: SourceActionState,
    formData: FormData,
  ): Promise<SourceActionState> => {
    const sourceId = getSelectedSourceId(formData);
    const result = await uploadDocumentAction(sourceId, formData);
    if (!result.error) {
      formRef.current?.reset();
    }
    return result;
  };

  const [state, action, isPending] = useActionState(submit, initialState);
  const hasSources = sources.length > 0;

  return (
    <form ref={formRef} action={action}>
      <div>
        <label htmlFor="upload-source">Source</label>
        <select
          id="upload-source"
          name="sourceId"
          required
          disabled={isPending || !hasSources}
        >
          <option value="">Select a source…</option>
          {sources.map((source) => (
            <option key={source.id} value={source.id}>
              {source.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="source-file">Document</label>
        <input
          id="source-file"
          name="file"
          type="file"
          required
          accept=".txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json"
          disabled={isPending || !hasSources}
        />
        <small>Plain text, Markdown, CSV, or JSON; maximum 10 MB.</small>
      </div>
      <Status state={state} />
      <button type="submit" disabled={isPending || !hasSources}>
        {isPending ? "Uploading…" : "Upload and enqueue"}
      </button>
      {!hasSources ? (
        <p>Register a source before uploading a document.</p>
      ) : null}
    </form>
  );
}

function Status({ state }: { state: SourceActionState }) {
  if (state.error) {
    return <p role="alert">{state.error}</p>;
  }
  return state.message ? <p role="status">{state.message}</p> : null;
}

function getSelectedSourceId(formData: FormData): string {
  const value = formData.get("sourceId");
  return typeof value === "string" ? value : "";
}
