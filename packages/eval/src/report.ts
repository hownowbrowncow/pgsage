/**
 * Report formatters — convert a Scoreboard into JSON or Markdown.
 *
 * No I/O. Callers (index.ts) are responsible for writing files.
 */

import type { Scoreboard, QuestionCategory } from "./types.js";

// ---------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------

export function toJSON(scoreboard: Scoreboard): string {
  return JSON.stringify(scoreboard, null, 2);
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

export function toMarkdown(scoreboard: Scoreboard): string {
  const date = new Date(scoreboard.timestamp).toISOString().slice(0, 10);
  const { metrics } = scoreboard;

  const pct = (n: number): string =>
    isNaN(n) ? "N/A" : `${(n * 100).toFixed(1)}%`;

  const ms = (n: number): string => `${Math.round(n)}ms`;

  const passedFrac = (pass: number, total: number): string =>
    `${pass}/${total}`;

  const lines: string[] = [
    `## pgsage Eval Results — ${date}`,
    "",
    `**Model:** \`${scoreboard.model}\`  `,
    `**Questions:** ${scoreboard.totalQuestions}  `,
    `**Run at:** ${scoreboard.timestamp}`,
    "",
    "### Summary Metrics",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Execution Success | ${pct(metrics.executionSuccessRate)} (${passedFrac(scoreboard.totalQuestions - scoreboard.errored, scoreboard.totalQuestions)}) |`,
    `| Result Correctness | ${pct(metrics.resultCorrectnessRate)} (${passedFrac(scoreboard.passed, scoreboard.totalQuestions)}) |`,
    `| Assumption Accuracy (ambiguous Qs) | ${pct(metrics.assumptionAccuracyRate)} |`,
    `| Self-Correction Recovery | ${pct(metrics.selfCorrectionRecoveryRate)} |`,
    `| Avg Duration | ${ms(metrics.avgDurationMs)} |`,
    `| Median Duration | ${ms(metrics.medianDurationMs)} |`,
    "",
    "### Results by Category",
    "",
    "| Category | Pass | Fail | Error | Total |",
    "|----------|------|------|-------|-------|",
  ];

  const categories: QuestionCategory[] = [
    "simple",
    "ranking",
    "cross_category",
    "ambiguous",
  ];

  for (const cat of categories) {
    const catResults = scoreboard.results.filter((r) => r.category === cat);
    const pass = catResults.filter((r) => r.status === "pass").length;
    const fail = catResults.filter((r) => r.status === "fail").length;
    const err = catResults.filter((r) => r.status === "error").length;
    lines.push(
      `| ${cat} | ${pass} | ${fail} | ${err} | ${catResults.length} |`,
    );
  }

  lines.push("", "### Individual Results", "");
  lines.push(
    "| ID | Status | Duration | Retries | Details |",
    "|----|--------|----------|---------|---------|",
  );

  for (const r of scoreboard.results) {
    const statusIcon =
      r.status === "pass" ? "✅ PASS" : r.status === "fail" ? "❌ FAIL" : "⚠️ ERROR";
    const dur = `${(r.durationMs / 1000).toFixed(1)}s`;
    // Truncate long details for table readability
    const details =
      r.validationDetails.length > 80
        ? r.validationDetails.slice(0, 77) + "..."
        : r.validationDetails;
    lines.push(
      `| ${r.id} | ${statusIcon} | ${dur} | ${r.retries} | ${details} |`,
    );
  }

  lines.push("", "### Failed / Errored Questions", "");

  const notPassed = scoreboard.results.filter((r) => r.status !== "pass");
  if (notPassed.length === 0) {
    lines.push("_All questions passed!_");
  } else {
    for (const r of notPassed) {
      lines.push(`#### ${r.id} — ${r.status.toUpperCase()}`);
      lines.push("");
      lines.push(`**Question:** ${r.question}`);
      lines.push("");
      if (r.error) {
        lines.push(`**Error:** ${r.error}`);
        lines.push("");
      }
      lines.push(`**Validation:** ${r.validationDetails}`);
      if (r.sql) {
        lines.push("");
        lines.push("**SQL produced:**");
        lines.push("```sql");
        lines.push(r.sql);
        lines.push("```");
      }
      if (r.assumptions.length > 0) {
        lines.push("");
        lines.push("**Assumptions surfaced:**");
        for (const a of r.assumptions) {
          lines.push(`- ${a}`);
        }
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Console summary (for stdout)
// ---------------------------------------------------------------------------

export function toConsoleSummary(scoreboard: Scoreboard): string {
  const { metrics } = scoreboard;
  const pct = (n: number): string =>
    isNaN(n) ? "N/A" : `${(n * 100).toFixed(1)}%`;

  const lines = [
    "",
    "─────────────────────────────────────────────",
    "  pgsage Eval Complete",
    "─────────────────────────────────────────────",
    `  Total questions  : ${scoreboard.totalQuestions}`,
    `  Passed           : ${scoreboard.passed}`,
    `  Failed           : ${scoreboard.failed}`,
    `  Errors           : ${scoreboard.errored}`,
    "",
    `  Execution success: ${pct(metrics.executionSuccessRate)}`,
    `  Result correct   : ${pct(metrics.resultCorrectnessRate)}`,
    `  Assumption accur.: ${pct(metrics.assumptionAccuracyRate)}`,
    `  Self-corr recov. : ${pct(metrics.selfCorrectionRecoveryRate)}`,
    "",
    `  Avg duration     : ${Math.round(metrics.avgDurationMs)}ms`,
    `  Median duration  : ${Math.round(metrics.medianDurationMs)}ms`,
    "─────────────────────────────────────────────",
    "",
  ];

  return lines.join("\n");
}
