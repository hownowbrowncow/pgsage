/**
 * Validator
 *
 * AST-level safety check on generated SQL: rejects writes, DDL, multi-statement
 * payloads, and known-dangerous functions (e.g. pg_sleep). Read-only enforcement
 * lives here as the first line of defense (the read-only DB role is the second).
 *
 * Not yet implemented — Phase 3.
 */

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export function validate(_sql: string): ValidationResult {
  throw new Error("Not implemented: validator.validate()");
}
