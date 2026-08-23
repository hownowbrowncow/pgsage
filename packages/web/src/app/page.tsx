"use client";

import { useState, useCallback } from "react";
import { Alert } from "@mantine/core";
import { useQuery } from "@/hooks/useQuery";
import { SearchBar } from "@/components/SearchBar/SearchBar";
import { LoadingIndicator } from "@/components/LoadingIndicator/LoadingIndicator";
import type { QueryResult } from "@/types/query";

/** Safely stringify a DB cell value without triggering no-base-to-string. */
function primitiveString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean" || typeof val === "bigint") {
    return String(val);
  }
  return JSON.stringify(val);
}

export default function HomePage() {
  const [inputVal, setInputVal] = useState("");
  const { state, submit, toggle } = useQuery();
  const docked = state.results.length > 0 || state.loading;

  const handleSubmit = useCallback(() => {
    const q = inputVal.trim();
    if (!q || state.loading) return;
    submit(q);
    setInputVal("");
  }, [inputVal, state.loading, submit]);

  return (
    <main style={{ minHeight: "100vh", background: "var(--color-bg)" }}>
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "0 20px" }}>
        <SearchBar
          value={inputVal}
          onChange={setInputVal}
          onSubmit={handleSubmit}
          loading={state.loading}
          docked={docked}
        />

        <LoadingIndicator step={state.step} visible={state.loading} />

        {state.error && (
          <Alert
            color="red"
            title="Error"
            withCloseButton
            onClose={() => submit("")} // clears error by triggering empty submit (no-op)
            style={{ marginTop: 24 }}
          >
            {state.error}
          </Alert>
        )}

        <div style={{ paddingBottom: 80 }}>
          {state.results.map((r) => (
            <ResultItem key={r.id} result={r} onToggle={toggle} />
          ))}
        </div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Minimal result rendering (will be replaced by ResultCard in Phase 7)
// ---------------------------------------------------------------------------

function ResultItem({
  result,
  onToggle,
}: {
  result: QueryResult;
  onToggle: (id: number, key: "sqlOpen" | "tableOpen") => void;
}) {
  return (
    <div
      style={{
        padding: "36px 0 32px 0",
        borderBottom: "1px solid var(--color-border)",
        animation: "ps-rise 220ms ease-out",
      }}
    >
      {/* Question header */}
      <div
        style={{
          fontSize: 13,
          fontWeight: 500,
          color: "var(--color-muted)",
          marginBottom: 10,
        }}
      >
        {result.question}
      </div>

      {/* Prose answer */}
      <p
        style={{
          fontSize: 16.5,
          lineHeight: 1.6,
          color: "var(--color-fg)",
          margin: "0 0 24px 0",
          maxWidth: 640,
        }}
      >
        {result.answer}
      </p>

      {/* Assumptions */}
      {result.assumptions.length > 0 && (
        <div
          style={{
            fontSize: 13,
            color: "var(--color-muted)",
            marginBottom: 16,
            lineHeight: 1.5,
          }}
        >
          {result.assumptions.map((a, i) => (
            <div key={i} style={{ marginBottom: 2 }}>
              &middot; {a}
            </div>
          ))}
        </div>
      )}

      {/* Toggle buttons */}
      <div style={{ display: "flex", gap: 18, marginTop: 24 }}>
        <ToggleButton
          label={result.sqlOpen ? "Hide query" : "Show query"}
          onClick={() => onToggle(result.id, "sqlOpen")}
        />
        <ToggleButton
          label={result.tableOpen ? "Hide data table" : "Show data table"}
          onClick={() => onToggle(result.id, "tableOpen")}
        />
      </div>

      {/* SQL panel */}
      {result.sqlOpen && (
        <pre
          style={{
            margin: "14px 0 0 0",
            background: "var(--color-card)",
            border: "1px solid var(--color-border)",
            borderRadius: 12,
            padding: "16px 18px",
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize: 13,
            lineHeight: 1.55,
            color: "var(--color-fg)",
            overflowX: "auto",
            whiteSpace: "pre-wrap",
          }}
        >
          {result.sql}
        </pre>
      )}

      {/* Data table */}
      {result.tableOpen && result.rows.length > 0 && (
        <div
          style={{
            marginTop: 14,
            border: "1px solid var(--color-border)",
            borderRadius: 12,
            overflow: "hidden",
            background: "var(--color-card)",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${String(result.fields.length)}, 1fr)`,
              borderBottom: "1px solid var(--color-border)",
            }}
          >
            {result.fields.map((f) => (
              <div
                key={f}
                style={{
                  padding: "10px 14px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--color-muted)",
                }}
              >
                {f}
              </div>
            ))}
          </div>
          {/* Rows */}
          {result.rows.map((row, ri) => (
            <div
              key={ri}
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${String(result.fields.length)}, 1fr)`,
                borderBottom: "1px solid var(--color-border)",
              }}
            >
              {result.fields.map((f) => (
                <div
                  key={f}
                  style={{
                    padding: "9px 14px",
                    fontSize: 12.5,
                    color: "var(--color-fg)",
                    fontFamily: "'IBM Plex Mono', monospace",
                  }}
                >
                  {primitiveString(row[f])}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ToggleButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      type="button"
      style={{
        border: "none",
        background: "transparent",
        padding: 0,
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 13,
        fontWeight: 500,
        color: "var(--color-accent)",
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );
}
