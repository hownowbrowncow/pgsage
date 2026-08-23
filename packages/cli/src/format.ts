/**
 * Output formatters for the pgsage CLI.
 *
 * Four output modes:
 *   table    — default. coloured table with assumptions + SQL footer.
 *   json     — full QueryResponse serialised as pretty-printed JSON.
 *   sql      — only the generated SQL, suitable for piping to psql.
 *   raw      — rows as a JSON array, suitable for jq.
 */

import chalk from "chalk";
import type { QueryResponse } from "@pgsage/core";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Safely stringify any primitive DB value without triggering no-base-to-string. */
function primitiveString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean" || typeof val === "bigint") {
    return String(val);
  }
  return JSON.stringify(val);
}

// ---------------------------------------------------------------------------
// Table output (default)
// ---------------------------------------------------------------------------

export function formatTable(response: QueryResponse): string {
  const lines: string[] = [];

  if (response.rowCount === 0) {
    lines.push(chalk.yellow("  No results returned."));
    appendFooter(lines, response);
    return lines.join("\n");
  }

  // Build column widths
  const fields = response.fields.length > 0
    ? response.fields
    : Object.keys(response.rows[0] ?? {});

  const widths = fields.map((f) => f.length);
  for (const row of response.rows) {
    fields.forEach((f, i) => {
      const val = primitiveString(row[f]);
      if (val.length > widths[i]!) widths[i] = val.length;
    });
  }

  // Cap column widths at 40 chars for readability
  const cappedWidths = widths.map((w) => Math.min(w, 40));

  const sep = "─".repeat(cappedWidths.reduce((s, w) => s + w + 3, 1));

  // Header
  lines.push(chalk.dim("  " + sep));
  const headerCells = fields
    .map((f, i) => chalk.bold(f.padEnd(cappedWidths[i]!)))
    .join(chalk.dim(" │ "));
  lines.push(chalk.dim("  │ ") + headerCells + chalk.dim(" │"));
  lines.push(chalk.dim("  " + sep));

  // Rows
  for (const row of response.rows) {
    const cells = fields
      .map((f, i) => {
        const cellVal = row[f];
        const val = cellVal === null || cellVal === undefined
          ? chalk.dim("null")
          : primitiveString(cellVal);
        const truncated = val.length > 40 ? val.slice(0, 37) + "..." : val;
        return truncated.padEnd(cappedWidths[i]!);
      })
      .join(chalk.dim(" │ "));
    lines.push(chalk.dim("  │ ") + cells + chalk.dim(" │"));
  }

  lines.push(chalk.dim("  " + sep));

  // Row count / truncation notice
  if (response.truncated) {
    lines.push(
      chalk.yellow(
        `\n  Showing first ${response.rowCount} rows (result truncated — increase --row-limit to see more).`,
      ),
    );
  } else {
    lines.push(chalk.dim(`\n  ${response.rowCount} row${response.rowCount === 1 ? "" : "s"}`));
  }

  appendFooter(lines, response);
  return lines.join("\n");
}

function appendFooter(lines: string[], response: QueryResponse): void {
  // Assumptions
  if (response.assumptions.length > 0) {
    lines.push("");
    lines.push(chalk.cyan("  Assumptions:"));
    for (const a of response.assumptions) {
      lines.push(chalk.dim("  · ") + a);
    }
  }

  // Self-correction notice
  if (response.attempts.length > 0) {
    lines.push("");
    lines.push(
      chalk.dim(
        `  (Self-corrected after ${response.attempts.length} failed attempt${response.attempts.length === 1 ? "" : "s"}.)`,
      ),
    );
  }

  // SQL
  lines.push("");
  lines.push(chalk.cyan("  SQL:"));
  const indented = response.sql
    .split("\n")
    .map((l) => chalk.dim("  ") + chalk.green(l))
    .join("\n");
  lines.push(indented);
}

// ---------------------------------------------------------------------------
// JSON output
// ---------------------------------------------------------------------------

export function formatJson(response: QueryResponse): string {
  return JSON.stringify(response, null, 2);
}

// ---------------------------------------------------------------------------
// SQL-only output
// ---------------------------------------------------------------------------

export function formatSql(response: QueryResponse): string {
  return response.sql;
}

// ---------------------------------------------------------------------------
// Raw rows output (JSON array)
// ---------------------------------------------------------------------------

export function formatRaw(response: QueryResponse): string {
  return JSON.stringify(response.rows, null, 2);
}

// ---------------------------------------------------------------------------
// Error output
// ---------------------------------------------------------------------------

export function formatError(message: string): string {
  return chalk.red("  Error: ") + message;
}

// ---------------------------------------------------------------------------
// Spinner helpers (simple dots — no ora dependency)
// ---------------------------------------------------------------------------

/**
 * Writes a status message to stderr (so it doesn't pollute stdout piped output).
 * Returns a stop function that clears the line.
 */
export function startSpinner(message: string): () => void {
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  const isTTY = process.stderr.isTTY;

  if (!isTTY) {
    process.stderr.write(message + "\n");
    return () => { /* no-op in non-TTY */ };
  }

  const timer = setInterval(() => {
    process.stderr.write(`\r${chalk.cyan(frames[i % frames.length]!)} ${message}`);
    i++;
  }, 80);

  return () => {
    clearInterval(timer);
    process.stderr.write("\r\x1b[K"); // clear line
  };
}
