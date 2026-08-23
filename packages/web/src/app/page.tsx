"use client";

import { useState, useCallback } from "react";
import { useQuery } from "@/hooks/useQuery";
import { SearchBar } from "@/components/SearchBar/SearchBar";
import { LoadingIndicator } from "@/components/LoadingIndicator/LoadingIndicator";
import { ResultCard } from "@/components/ResultCard/ResultCard";

export default function HomePage() {
  const [inputVal, setInputVal] = useState("");
  const { state, submit, toggle, clearError } = useQuery();
  const docked = state.results.length > 0 || state.loading;

  const handleSubmit = useCallback(() => {
    const q = inputVal.trim();
    if (!q || state.loading) return;
    submit(q);
    setInputVal("");
  }, [inputVal, state.loading, submit]);

  const handleExampleClick = useCallback(
    (question: string) => {
      if (state.loading) return;
      submit(question);
      setInputVal("");
    },
    [state.loading, submit],
  );

  const handleTryAgain = useCallback(() => {
    if (!state.lastQuestion || state.loading) return;
    clearError();
    submit(state.lastQuestion);
  }, [state.lastQuestion, state.loading, clearError, submit]);

  return (
    <main style={{ minHeight: "100vh", background: "var(--color-bg)" }}>
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "0 20px" }}>
        <SearchBar
          value={inputVal}
          onChange={setInputVal}
          onSubmit={handleSubmit}
          onExampleClick={handleExampleClick}
          loading={state.loading}
          docked={docked}
          topic="Census ACS data"
        />

        <LoadingIndicator
          step={state.step}
          stepLabel={state.stepLabel}
          elapsedMs={state.elapsedMs}
          visible={state.loading}
        />

        {state.error && (
          <ErrorBanner
            message={state.error}
            lastQuestion={state.lastQuestion}
            onTryAgain={handleTryAgain}
            onDismiss={clearError}
          />
        )}

        <div style={{ paddingBottom: 80 }}>
          {state.results.map((r) => (
            <ResultCard key={r.id} result={r} onToggle={toggle} />
          ))}
        </div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Error banner with try-again action
// ---------------------------------------------------------------------------

function ErrorBanner({
  message,
  lastQuestion,
  onTryAgain,
  onDismiss,
}: {
  message: string;
  lastQuestion: string;
  onTryAgain: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      style={{
        marginTop: 24,
        padding: "14px 18px",
        background: "rgba(220, 38, 38, 0.06)",
        border: "1px solid rgba(220, 38, 38, 0.2)",
        borderRadius: 12,
        display: "flex",
        alignItems: "flex-start",
        gap: 14,
      }}
    >
      <div style={{ flex: 1 }}>
        <div
          style={{
            fontSize: 13.5,
            fontWeight: 500,
            color: "#b91c1c",
            marginBottom: 4,
          }}
        >
          Something went wrong
        </div>
        <div style={{ fontSize: 13, color: "#dc2626", lineHeight: 1.5 }}>
          {message}
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, flexShrink: 0 }}>
        {lastQuestion && (
          <button
            onClick={onTryAgain}
            type="button"
            style={{
              border: "1px solid rgba(220, 38, 38, 0.3)",
              background: "transparent",
              borderRadius: 8,
              padding: "6px 14px",
              fontSize: 13,
              fontWeight: 500,
              color: "#b91c1c",
              cursor: "pointer",
              fontFamily: "Inter, system-ui, sans-serif",
            }}
          >
            Try again
          </button>
        )}
        <button
          onClick={onDismiss}
          type="button"
          style={{
            border: "none",
            background: "transparent",
            padding: "6px 8px",
            fontSize: 18,
            color: "#b91c1c",
            cursor: "pointer",
            lineHeight: 1,
            opacity: 0.6,
          }}
          aria-label="Dismiss error"
        >
          ×
        </button>
      </div>
    </div>
  );
}
