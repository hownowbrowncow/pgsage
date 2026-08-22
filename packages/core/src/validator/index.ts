/**
 * Validator
 *
 * AST-level safety check on generated SQL: rejects writes, DDL, multi-statement
 * payloads, and known-dangerous functions (e.g. pg_sleep). Read-only enforcement
 * lives here as the first line of defense (the read-only DB role is the second).
 */

import { parse, astVisitor } from "pgsql-ast-parser";
import type { Statement, WithStatement, WithStatementBinding } from "pgsql-ast-parser";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: boolean;
  /** Human-readable reason when valid === false. */
  reason?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Statement types that are unconditionally forbidden.
 * The planner should only ever emit a single SELECT, WITH, or VALUES.
 */
const BANNED_STATEMENT_TYPES = new Set<string>([
  "insert",
  "update",
  "delete",
  "drop table",
  "drop",
  "truncate table",
  "create table",
  "create index",
  "create extension",
  "create view",
  "create materialized view",
  "refresh materialized view",
  "create sequence",
  "create schema",
  "create enum",
  "create composite type",
  "create function",
  "drop function",
  "alter table",
  "alter index",
  "alter sequence",
  "alter enum",
  "begin",
  "commit",
  "rollback",
  "start transaction",
  "set global",
  "set timezone",
  "set names",
  "tablespace",
  "do",
  "raise",
  "prepare",
  "deallocate",
  "comment",
]);

/**
 * PostgreSQL built-in functions that pose security or availability risks.
 * These are rejected even inside an otherwise valid SELECT.
 */
const DANGEROUS_FUNCTIONS = new Set<string>([
  // Process / availability
  "pg_sleep",
  "pg_terminate_backend",
  "pg_cancel_backend",
  "pg_reload_conf",
  "pg_rotate_logfile",
  "pg_switch_wal",

  // File system access
  "pg_read_file",
  "pg_read_binary_file",
  "pg_ls_dir",
  "pg_ls_logdir",
  "pg_ls_waldir",
  "pg_ls_archive_statusdir",
  "pg_ls_tmpdir",
  "pg_stat_file",
  "pg_file_write",
  "pg_file_rename",
  "pg_file_unlink",

  // Network / foreign server
  "dblink",
  "dblink_connect",
  "dblink_exec",
  "dblink_open",

  // Large object (file-like I/O)
  "lo_import",
  "lo_export",
  "lo_create",
  "lo_unlink",

  // Copy (shell-out equivalent)
  "pg_copy_logical_replication_slot",
]);

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Recursively collect all CTE binding statement types from a WITH statement.
 * `with recursive` uses a different structure (its `bind` is a SelectFromUnion,
 * not an array), so only `with` needs the recursive scan.
 */
function collectWithBindingTypes(stmt: WithStatement): string[] {
  const types: string[] = [];
  for (const binding of stmt.bind) {
    const inner: WithStatementBinding = binding.statement;
    types.push(inner.type);
    // Recurse into nested WITH
    if (inner.type === "with") {
      types.push(...collectWithBindingTypes(inner));
    }
  }
  return types;
}

/**
 * Walk the full AST of a statement and collect all function call names.
 * Uses astVisitor for a deep, recursive traversal.
 */
function collectFunctionCalls(stmt: Statement): string[] {
  const names: string[] = [];
  const visitor = astVisitor(() => ({
    call: (call) => {
      const name = call.function?.name;
      if (name) names.push(name.toLowerCase());
      visitor.super().call(call);
    },
  }));
  visitor.statement(stmt);
  return names;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validate a SQL string for safety. Returns `{ valid: true }` for read-only
 * SELECT / VALUES / WITH statements that contain no writes, DDL, or dangerous
 * function calls; returns `{ valid: false, reason }` otherwise.
 *
 * Checks performed (in order):
 * 1. Parse — reject if the SQL cannot be parsed at all.
 * 2. Single statement — reject multi-statement payloads (`;` separated).
 * 3. Allowed top-level type — must be `select`, `with`, or `values`.
 * 4. No write operations inside CTEs (WITH clauses).
 * 5. No dangerous function calls anywhere in the statement tree.
 */
export function validate(sql: string): ValidationResult {
  // --- 1. Parse ----------------------------------------------------------
  let statements: Statement[];
  try {
    statements = parse(sql);
  } catch (err) {
    return {
      valid: false,
      reason: `SQL parse error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  // --- 2. Single statement -----------------------------------------------
  if (statements.length === 0) {
    return { valid: false, reason: "Empty SQL statement: no statements parsed." };
  }
  if (statements.length > 1) {
    return {
      valid: false,
      reason: `Multi-statement SQL is not allowed (${statements.length} statements found).`,
    };
  }

  const stmt = statements[0]!;

  // --- 3. Allowed top-level statement type --------------------------------
  if (BANNED_STATEMENT_TYPES.has(stmt.type)) {
    return {
      valid: false,
      reason: `Statement type '${stmt.type}' is not allowed. Only SELECT queries are permitted.`,
    };
  }

  const ALLOWED_TOP_LEVEL = new Set(["select", "with", "with recursive", "values", "union"]);
  if (!ALLOWED_TOP_LEVEL.has(stmt.type)) {
    return {
      valid: false,
      reason: `Statement type '${stmt.type}' is not allowed. Only SELECT queries are permitted.`,
    };
  }

  // --- 4. No write operations in CTEs ------------------------------------
  // Only `with` (not `with recursive`) has array-of-bindings; `with recursive`
  // binds a SelectFromUnion which cannot contain write statements.
  if (stmt.type === "with") {
    const innerTypes = collectWithBindingTypes(stmt);
    for (const innerType of innerTypes) {
      if (BANNED_STATEMENT_TYPES.has(innerType)) {
        return {
          valid: false,
          reason: `Write operation '${innerType}' is not allowed inside a CTE.`,
        };
      }
    }
  }

  // --- 5. No dangerous function calls ------------------------------------
  const calls = collectFunctionCalls(stmt);
  for (const name of calls) {
    if (DANGEROUS_FUNCTIONS.has(name)) {
      return {
        valid: false,
        reason: `Function '${name}' is not allowed.`,
      };
    }
  }

  return { valid: true };
}
