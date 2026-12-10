import { fetchSources } from "./api";
import { CreateSourceForm, UploadDocumentForm } from "./SourceForms";
import { SourceTable } from "./SourceTable";
import type { Source } from "./types";
import styles from "../admin.module.css";

export const metadata = {
  title: "Sources — Cortex Admin",
};

export default async function SourcesPage() {
  let sources: Source[] = [];
  let error: string | null = null;

  try {
    sources = await fetchSources();
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Failed to load sources";
  }

  return (
    <main>
      <header>
        <h1>Sources</h1>
        <p className={styles.pageDescription}>
          Register organization-owned knowledge sources and enqueue documents
          for ingestion.
        </p>
      </header>

      {error ? (
        <div role="alert">{error}</div>
      ) : (
        <>
          <section>
            <h2>Registered sources</h2>
            <SourceTable sources={sources} />
          </section>

          <section>
            <h2>Register a source</h2>
            <CreateSourceForm />
          </section>

          <section>
            <h2>Upload a document</h2>
            <UploadDocumentForm sources={sources} />
          </section>
        </>
      )}
    </main>
  );
}
