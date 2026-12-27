/**
 * Executor
 *
 * Executes validated, cost-checked SQL against a read-only, pooled, timeout-bound
 * Postgres connection. The pool provided should use the `pgsage_readonly` role —
 * that role has no write/DDL grants, acting as a second line of defense behind
 * the AST validator.
 *
 * Automatic row limiting: if the SQL already has a top-level LIMIT clause its
 * value is left untouched; otherwise a LIMIT is appended. This prevents
 * runaway result sets that slip past the cost estimator.
 */

import { parse } from "pgsql-ast-parser";
import type pg from "pg";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ExecutorConfig {
  /** pg Pool connected as the read-only role (pgsage_readonly). */
  pool: InstanceType<typeof pg.Pool>;
  /**
   * Maximum number of rows returned. Appended as a LIMIT clause when the
   * query does not already include one. Default: 500.
   */
  rowLimit?: number;
  /**
   * Per-query statement timeout in milliseconds, set with SET LOCAL inside
   * the read-only transaction that wraps each query. Default: 30_000 ms.
   */
  statementTimeout?: number;
}

export interface ExecutionResult {
  /** The returned rows as plain objects keyed by column name. */
  rows: Record<string, unknown>[];
  /** Actual row count returned (after row-limit enforcement). */
  rowCount: number;
  /** Column names in result order. */
  fields: string[];
  /**
   * True when the result was capped at rowLimit. The caller should surface
   * this to the user so they know the result is incomplete.
   */
  truncated: boolean;
}

export interface Executor {
  execute(sql: string): Promise<ExecutionResult>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DEFAULT_ROW_LIMIT = 500;
const DEFAULT_STATEMENT_TIMEOUT = 30_000;

/**
 * Removes trailing semicolons, whitespace, and comments so a LIMIT clause can
 * be appended safely. Scans the SQL so that `;` or `--` inside string
 * literals, quoted identifiers, and dollar-quoted bodies are left alone.
 * Validated SQL is a single statement, so any unquoted `;` is a terminator.
 */
export function stripTrailingTerminators(sql: string): string {
  let lastSignificantEnd = 0;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i]!;
    const next = sql[i + 1];

    if (ch === "-" && next === "-") {
      const newline = sql.indexOf("\n", i);
      i = newline === -1 ? sql.length : newline + 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      const close = sql.indexOf("*/", i + 2);
      i = close === -1 ? sql.length : close + 2;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const escapes = ch === "'" && /[eE]/.test(sql[i - 1] ?? "");
      let j = i + 1;
      while (j < sql.length) {
        if (escapes && sql[j] === "\\") {
          j += 2;
          continue;
        }
        if (sql[j] === ch) {
          if (sql[j + 1] === ch) {
            j += 2;
            continue;
          }
          break;
        }
        j++;
      }
      i = Math.min(j + 1, sql.length);
      lastSignificantEnd = i;
      continue;
    }

    if (ch === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))?.[0];
      if (tag) {
        const close = sql.indexOf(tag, i + tag.length);
        i = close === -1 ? sql.length : close + tag.length;
        lastSignificantEnd = i;
        continue;
      }
    }

    if (ch !== ";" && !/\s/.test(ch)) {
      lastSignificantEnd = i + 1;
    }
    i++;
  }

  return sql.slice(0, lastSignificantEnd);
}

/**
 * Returns true when the top-level SELECT/WITH already has a LIMIT clause so
 * we don't stack an additional one. Uses the AST parser — if parsing fails
 * (shouldn't happen after validation) we conservatively assume no LIMIT.
 */
function hasTopLevelLimit(sql: string): boolean {
  try {
    const stmts = parse(sql);
    const stmt = stmts[0];
    if (!stmt) return false;

    // select, with, and union shapes all expose a `limit` property at the top
    // level when they carry one.
    if ("limit" in stmt && stmt.limit != null) return true;

    // `with` statements delegate to their `in` clause
    if (stmt.type === "with" && "limit" in stmt.in && stmt.in.limit != null) return true;

    return false;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Create an Executor that runs SQL on the supplied read-only pool with
 * automatic statement timeout and row-limit enforcement.
 *
 * @example
 * ```ts
 * const executor = createExecutor({ pool: readonlyPool, rowLimit: 200 });
 * const result = await executor.execute("SELECT * FROM public.estimates");
 * if (result.truncated) console.warn("Result was truncated to 200 rows");
 * ```
 */
export function createExecutor(config: ExecutorConfig): Executor {
  const rowLimit = config.rowLimit ?? DEFAULT_ROW_LIMIT;
  const statementTimeout = config.statementTimeout ?? DEFAULT_STATEMENT_TIMEOUT;

  return {
    async execute(sql: string): Promise<ExecutionResult> {
      const client = await config.pool.connect();
      try {
        // SET LOCAL only takes effect inside a transaction. READ ONLY also
        // makes Postgres reject writes even if the role were to allow them.
        await client.query("BEGIN TRANSACTION READ ONLY");
        await client.query(`SET LOCAL statement_timeout = ${statementTimeout}`);

        const body = stripTrailingTerminators(sql);
        const hasLimit = hasTopLevelLimit(body);
        const limitedSql = hasLimit ? body : `${body} LIMIT ${rowLimit}`;

        const res = await client.query(limitedSql);

        const rows = (res.rows as Record<string, unknown>[]);
        const fields = res.fields.map((f) => f.name);
        const truncated = !hasLimit && rows.length >= rowLimit;

        return {
          rows,
          rowCount: rows.length,
          fields,
          truncated,
        };
      } finally {
        await client.query("ROLLBACK").catch(() => undefined);
        client.release();
      }
    },
  };
}
