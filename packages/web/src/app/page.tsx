"use client";

import { useState, useCallback } from "react";
import { Alert } from "@mantine/core";
import { useQuery } from "@/hooks/useQuery";
import { SearchBar } from "@/components/SearchBar/SearchBar";
import { LoadingIndicator } from "@/components/LoadingIndicator/LoadingIndicator";
import { ResultCard } from "@/components/ResultCard/ResultCard";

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
            onClose={() => submit("")}
            style={{ marginTop: 24 }}
          >
            {state.error}
          </Alert>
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
