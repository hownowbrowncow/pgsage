# @pgsage/loaders

## 0.2.0

### Minor Changes

- 6b5b62e: Harden query execution and read-only access.

  **Breaking:** `DATABASE_READONLY_URL` is now required by the CLI. It no longer falls back to the admin `DATABASE_URL`.

  **Upgrading an existing database:** run `pnpm migrate up` to restrict the `pgsage_readonly` role to `geography`, `variables` and `estimates`, then `pnpm --filter @pgsage/loaders index:census` to drop housekeeping tables from the schema index.

  - Executor: a trailing semicolon or comment no longer breaks the appended `LIMIT`. Each query runs in a `BEGIN TRANSACTION READ ONLY` block, so the per-query `statement_timeout` now actually applies.
  - `createReadonlyPool` sets `default_transaction_read_only=on`.
  - The winning query is no longer executed a second time. `CorrectionResult` now carries the `ExecutionResult` of the winning plan.
  - `indexSchema` accepts a `tables` allowlist and a `prune` option, and reports `rowsDeleted`.
  - Census loader: indexes only the agent-queryable tables, and adds an `--index-only` mode (`index:census` script).

### Patch Changes

- Updated dependencies [6b5b62e]
  - @pgsage/core@0.2.0
