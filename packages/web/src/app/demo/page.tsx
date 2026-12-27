"use client";

import { DemoHero } from "@/components/Demo/DemoHero/DemoHero";
import { DemoParallax } from "@/components/Demo/DemoParallax/DemoParallax";
import { DemoConnector } from "@/components/Demo/DemoConnector/DemoConnector";
import {
  DemoStage,
  ExplainHeading,
  ExplainText,
  ExplainPills,
  ExplainCode,
} from "@/components/Demo/DemoStage/DemoStage";
import { RetrieverStage } from "@/components/Demo/stages/RetrieverStage";
import { PlannerStage } from "@/components/Demo/stages/PlannerStage";
import { ValidatorStage } from "@/components/Demo/stages/ValidatorStage";
import { CorrectorStage } from "@/components/Demo/stages/CorrectorStage";
import { ExplainerStage } from "@/components/Demo/stages/ExplainerStage";
import styles from "./page.module.css";

export default function DemoPage() {
  return (
    <div className={styles.root}>
      <DemoParallax />

      <main className={styles.main}>
        <DemoHero />

        <div className={styles.pipeline}>
          <DemoConnector stageCount={5} />

          {/* ── Stage 1: Schema Retrieval ──────────────────────────────────── */}
          <DemoStage
            index={1}
            label="Retrieval"
            title="Schema retrieval via pgvector"
            children={(inView) => <RetrieverStage inView={inView} />}
            explanation={(inView) => (
              <>
                <ExplainHeading inView={inView} delay={0.1}>
                  Semantic search, not keyword matching
                </ExplainHeading>
                <ExplainText inView={inView} delay={0.2}>
                  The question is embedded into a 1024-dimensional vector using
                  Voyage AI&apos;s <code>voyage-4-lite</code> model. That vector is
                  compared against pre-embedded descriptions of every table and
                  column in the database using pgvector&apos;s cosine distance
                  operator (<code>&lt;=&gt;</code>).
                </ExplainText>
                <ExplainText inView={inView} delay={0.3}>
                  This means pgsage finds schema objects that are{" "}
                  <em>semantically relevant</em> — not just objects whose names
                  happen to match words in the question. A question about
                  &ldquo;income&rdquo; correctly surfaces the ACS variable{" "}
                  <code>B19013_001E</code> even though that string appears
                  nowhere in the question.
                </ExplainText>
                <ExplainPills
                  inView={inView}
                  baseDelay={0.4}
                  items={[
                    { label: "Provider", value: "Voyage AI" },
                    { label: "Model", value: "voyage-4-lite" },
                    { label: "Dimensions", value: "1024" },
                    { label: "Metric", value: "cosine" },
                    { label: "Top K", value: "10 chunks" },
                    { label: "Storage", value: "pgvector" },
                  ]}
                />
                <ExplainCode inView={inView} delay={0.75}>
                  {`SELECT content, 1 - (embedding <=> $1) AS score
FROM schema_embeddings
ORDER BY embedding <=> $1
LIMIT 10;`}
                </ExplainCode>
              </>
            )}
          />

          {/* ── Stage 2: SQL Planning ──────────────────────────────────────── */}
          <DemoStage
            index={2}
            label="Planning"
            title="SQL generation with structured output"
            reverse
            children={(inView) => <PlannerStage inView={inView} />}
            explanation={(inView) => (
              <>
                <ExplainHeading inView={inView} delay={0.1}>
                  Grounded, not hallucinated
                </ExplainHeading>
                <ExplainText inView={inView} delay={0.2}>
                  The top-K schema chunks are injected into a system prompt
                  alongside few-shot SQL examples. Claude is asked to return a{" "}
                  <strong>structured response</strong> — not free-form text —
                  enforced by a Zod schema via Mastra&apos;s agent framework. This
                  guarantees the output always contains <code>sql</code>,{" "}
                  <code>assumptions</code>, and <code>displayHint</code> fields,
                  with no extra parsing needed.
                </ExplainText>
                <ExplainText inView={inView} delay={0.3}>
                  The <code>displayHint</code> tells the UI which visualization
                  component to render — <code>bar</code>, <code>big</code>,{" "}
                  <code>statrow</code>, <code>grouped</code>, or{" "}
                  <code>table</code> — chosen by the model based on the shape
                  of the data it expects to return.
                </ExplainText>
                <ExplainPills
                  inView={inView}
                  baseDelay={0.4}
                  items={[
                    { label: "Model", value: "Claude Sonnet" },
                    { label: "Framework", value: "Mastra" },
                    { label: "Output", value: "Zod schema" },
                    { label: "Few-shot", value: "yes" },
                    { label: "displayHint", value: "5 types" },
                  ]}
                />
                <ExplainCode inView={inView} delay={0.72}>
                  {`const PlanResultSchema = z.object({
  sql:         z.string(),
  assumptions: z.array(z.string()),
  displayHint: z.enum([
    "big","statrow","bar","grouped","table"
  ]),
});`}
                </ExplainCode>
              </>
            )}
          />

          {/* ── Stage 3: Validation & Execution ───────────────────────────── */}
          <DemoStage
            index={3}
            label="Validation"
            title="Three-gate safety check"
            children={(inView) => <ValidatorStage inView={inView} />}
            explanation={(inView) => (
              <>
                <ExplainHeading inView={inView} delay={0.1}>
                  Defense in depth
                </ExplainHeading>
                <ExplainText inView={inView} delay={0.2}>
                  Before any SQL touches the database, it passes three sequential
                  gates. The first is a static AST parse — the query must be a
                  single <code>SELECT</code> statement with no DDL, DML, or
                  dangerous functions like <code>pg_sleep</code> or{" "}
                  <code>dblink</code>.
                </ExplainText>
                <ExplainText inView={inView} delay={0.3}>
                  Queries that pass the AST check are handed to PostgreSQL&apos;s{" "}
                  <code>EXPLAIN</code> to estimate cost and row count before
                  execution. Queries exceeding 1M cost units or 500K estimated
                  rows are rejected without touching real data. Finally,
                  execution runs on a read-only connection pool with a 30s
                  statement timeout and automatic <code>LIMIT 500</code>{" "}
                  injection if the query doesn&apos;t already have one.
                </ExplainText>
                <ExplainPills
                  inView={inView}
                  baseDelay={0.42}
                  items={[
                    { label: "Gate 1", value: "AST parse" },
                    { label: "Gate 2", value: "EXPLAIN cost" },
                    { label: "Gate 3", value: "Execute" },
                    { label: "Cost limit", value: "1M units" },
                    { label: "Row limit", value: "500K est." },
                    { label: "Timeout", value: "30s" },
                  ]}
                />
                <ExplainCode inView={inView} delay={0.75}>
                  {`-- Blocked: non-SELECT
DELETE FROM estimates WHERE 1=1;

-- Blocked: cost > 1M
SELECT * FROM estimates; -- 808K rows

-- Blocked: dangerous function
SELECT pg_sleep(5);

-- Allowed ✓
SELECT ... LIMIT 10;`}
                </ExplainCode>
              </>
            )}
          />

          {/* ── Stage 4: Self-Correction ───────────────────────────────────── */}
          <DemoStage
            index={4}
            label="Correction"
            title="Self-correcting retry loop"
            reverse
            children={(inView) => <CorrectorStage inView={inView} />}
            explanation={(inView) => (
              <>
                <ExplainHeading inView={inView} delay={0.1}>
                  Errors become context
                </ExplainHeading>
                <ExplainText inView={inView} delay={0.2}>
                  When execution fails — or when a query with no{" "}
                  <code>WHERE</code> clause returns zero rows — the corrector
                  feeds the error message and the failing SQL back to the
                  planner as additional context. The planner tries again with
                  this information, up to three times.
                </ExplainText>
                <ExplainText inView={inView} delay={0.3}>
                  The zero-row heuristic is deliberately narrow. An unfiltered
                  query over a table with 808K rows can&apos;t legitimately come
                  back empty, so that result is treated as a bug — usually a
                  wrong table or join. Once a query has a <code>WHERE</code>{" "}
                  clause, an empty result may simply mean nothing matched, so
                  it&apos;s returned as-is rather than retried.
                </ExplainText>
                <ExplainPills
                  inView={inView}
                  baseDelay={0.42}
                  items={[
                    { label: "Max retries", value: "3" },
                    { label: "Trigger 1", value: "exec error" },
                    { label: "Trigger 2", value: "0 rows, no WHERE" },
                    { label: "Context", value: "error + SQL" },
                    { label: "Logged", value: "all attempts" },
                  ]}
                />
                <ExplainCode inView={inView} delay={0.72}>
                  {`interface PriorAttempt {
  sql:   string;
  error: string;
}
// Every failed attempt so far is fed
// back into the planner prompt on retry`}
                </ExplainCode>
              </>
            )}
          />

          {/* ── Stage 5: Explanation & Visualization ──────────────────────── */}
          <DemoStage
            index={5}
            label="Explanation"
            title="Prose answer & adaptive visualization"
            children={(inView) => <ExplainerStage inView={inView} />}
            explanation={(inView) => (
              <>
                <ExplainHeading inView={inView} delay={0.1}>
                  Results humans can read
                </ExplainHeading>
                <ExplainText inView={inView} delay={0.2}>
                  The raw result rows are passed to Claude along with the
                  original question, the SQL, any assumptions, and the{" "}
                  <code>displayHint</code>. Claude writes a 1–3 sentence
                  natural-language summary. Row count is capped at 20 for the
                  explainer to keep token costs low.
                </ExplainText>
                <ExplainText inView={inView} delay={0.3}>
                  The <code>displayHint</code> chosen by the planner drives
                  which React component renders. A <code>transform</code> layer
                  handles field detection and smart formatting — dollar signs for
                  income fields, percent signs for rate fields, ±margin-of-error
                  for ACS estimates. The result is a visualization that fits the
                  data without any configuration.
                </ExplainText>
                <ExplainPills
                  inView={inView}
                  baseDelay={0.42}
                  items={[
                    { label: "Viz: big", value: "single scalar" },
                    { label: "Viz: statrow", value: "2-4 metrics" },
                    { label: "Viz: bar", value: "ranked list" },
                    { label: "Viz: grouped", value: "two series" },
                    { label: "Viz: table", value: "fallback" },
                    { label: "Row cap", value: "20 for LLM" },
                  ]}
                />
                <ExplainCode inView={inView} delay={0.75}>
                  {`// transform.ts
// "estimate" → $ prefix
// "pct" / "rate" → % suffix
// MOE field   → ±formatting
// displayHint + shape → component`}
                </ExplainCode>
              </>
            )}
          />
        </div>

        {/* Footer CTA */}
        <footer className={styles.footer}>
          <div className={styles.footerInner}>
            <h2 className={styles.footerTitle}>Try it yourself</h2>
            <p className={styles.footerText}>
              Query the Census ACS dataset with plain English.
            </p>
            <a href="/" className={styles.footerCta}>
              Open the playground →
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
}
