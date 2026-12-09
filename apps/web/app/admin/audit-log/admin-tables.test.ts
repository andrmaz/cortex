import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const source = readFileSync(new URL(url), "utf8");
    return {
      format: "module",
      shortCircuit: true,
      source: ts.transpileModule(source, {
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          module: ts.ModuleKind.ESNext,
        },
      }).outputText,
    };
  },
});

const { DeptTable } = await import("../departments/DeptTable.tsx");
const { AuditLogTable } = await import("./AuditLogTable.tsx");

test("department table keeps its records in a scrollable container", () => {
  const html = renderToStaticMarkup(
    createElement(DeptTable, {
      departments: [
        {
          id: "d1",
          name: "Research",
          organizationId: "o1",
          createdAt: "2024-01-01T00:00:00Z",
          updatedAt: "2024-01-01T00:00:00Z",
        },
      ],
    }),
  );
  assert.match(
    html,
    /^<div(?=[^>]* style="overflow-x:auto")(?=[^>]* role="region")(?=[^>]* aria-label="Departments table")(?=[^>]* tabindex="0")[^>]*><table/,
  );
  assert.match(html, /Research/);
  assert.match(html, /d1/);
  assert.match(
    renderToStaticMarkup(createElement(DeptTable, { departments: [] })),
    /No departments yet/,
  );
});

test("audit table retains expandable decision and citation details in a scrollable container", () => {
  const html = renderToStaticMarkup(
    createElement(AuditLogTable, {
      entries: [
        {
          id: "entry1",
          createdAt: "2024-01-01T00:00:00Z",
          actor: { userId: "u1", email: "user@example.test" },
          organizationId: "o1",
          department: { id: "d1", name: "Research" },
          query: "Example query",
          policyDecision: { allowed: true },
          citations: [
            {
              chunkId: "chunk1",
              documentId: "doc1",
              sourceId: "source1",
              score: 0.75,
            },
          ],
          latencyMs: 42,
        },
      ],
    }),
  );
  assert.match(
    html,
    /^<div(?=[^>]* style="overflow-x:auto")(?=[^>]* role="region")(?=[^>]* aria-label="Audit log table")(?=[^>]* tabindex="0")[^>]*><table/,
  );
  assert.match(html, /Example query/);
  assert.match(html, /<details>/);
  assert.match(html, /Policy decision/);
  assert.match(
    html,
    /<pre(?=[^>]* role="region")(?=[^>]* aria-label="Policy decision")(?=[^>]* tabindex="0")/,
  );
  assert.match(html, /chunk1/);
  assert.match(html, /42 ms/);
  assert.match(
    renderToStaticMarkup(createElement(AuditLogTable, { entries: [] })),
    /No audit entries match/,
  );
});
