"use client";

import { useMemo } from "react";
import type { QueryResult } from "@/types/query";
import { transformResult, primitiveString } from "@/lib/transform";
import { BigNumber } from "@/components/BigNumber/BigNumber";
import { StatRow } from "@/components/StatRow/StatRow";
import { BarChart } from "@/components/BarChart/BarChart";
import { GroupedBarChart } from "@/components/GroupedBarChart/GroupedBarChart";
import styles from "./ResultCard.module.css";

export interface ResultCardProps {
  result: QueryResult;
  onToggle: (id: number, key: "sqlOpen" | "tableOpen") => void;
}

export function ResultCard({ result, onToggle }: ResultCardProps) {
  const vizData = useMemo(() => transformResult(result), [result]);

  return (
    <div className={styles.card}>
      {/* Question header */}
      <div className={styles.question}>{result.question}</div>

      {/* Prose answer */}
      <p className={styles.answer}>{result.answer}</p>

      {/* Visualization */}
      <VizDispatch data={vizData} />

      {/* Assumptions */}
      {result.assumptions.length > 0 && (
        <div className={styles.assumptions}>
          {result.assumptions.map((a, i) => (
            <div key={i} className={styles.assumption}>
              &middot; {a}
            </div>
          ))}
        </div>
      )}

      {/* Toggle buttons */}
      <div className={styles.toggles}>
        <button
          className={styles.toggleBtn}
          onClick={() => onToggle(result.id, "sqlOpen")}
          type="button"
        >
          {result.sqlOpen ? "Hide query" : "Show query"}
        </button>
        <button
          className={styles.toggleBtn}
          onClick={() => onToggle(result.id, "tableOpen")}
          type="button"
        >
          {result.tableOpen ? "Hide data table" : "Show data table"}
        </button>
      </div>

      {/* SQL panel */}
      {result.sqlOpen && (
        <pre className={styles.sqlPanel}>{result.sql}</pre>
      )}

      {/* Data table */}
      {result.tableOpen && result.rows.length > 0 && (
        <DataTable fields={result.fields} rows={result.rows} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Viz dispatch — renders the appropriate component based on vizData.kind
// ---------------------------------------------------------------------------

function VizDispatch({
  data,
}: {
  data: ReturnType<typeof transformResult>;
}) {
  switch (data.kind) {
    case "big":
      return <BigNumber {...data} />;
    case "statrow":
      return <StatRow {...data} />;
    case "bar":
      return <BarChart {...data} />;
    case "grouped":
      return <GroupedBarChart {...data} />;
    case "table":
      return null; // Table is already available via the toggle
  }
}

// ---------------------------------------------------------------------------
// Inline DataTable — simple grid, matches design spec
// ---------------------------------------------------------------------------

function DataTable({
  fields,
  rows,
}: {
  fields: string[];
  rows: Record<string, unknown>[];
}) {
  const gridCols = `repeat(${String(fields.length)}, 1fr)`;

  return (
    <div className={styles.tableContainer}>
      <div className={styles.tableHeader} style={{ display: "grid", gridTemplateColumns: gridCols }}>
        {fields.map((f) => (
          <div key={f} className={styles.headerCell}>
            {f}
          </div>
        ))}
      </div>
      {rows.map((row, ri) => (
        <div
          key={ri}
          className={styles.tableRow}
          style={{ display: "grid", gridTemplateColumns: gridCols }}
        >
          {fields.map((f) => (
            <div key={f} className={styles.bodyCell}>
              {primitiveString(row[f])}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
