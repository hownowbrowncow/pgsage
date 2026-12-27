/**
 * Shared pg Pool factory.
 *
 * All stages that need a database connection should create their pool through
 * one of these factories so that connection defaults are applied consistently
 * across the SDK.
 *
 * pg is a peerDependency of @pgsage/core — the caller is responsible for
 * installing it.  We import via a type-only import so that the factory
 * signature is typed at build time without bundling pg.
 */

import pg from "pg";

const { Pool } = pg;

export interface PoolOptions {
  /** Maximum number of connections in the pool. Default: 5. */
  max?: number;
  /**
   * Milliseconds a client may sit idle before being closed.
   * Default: 30 000 ms.
   */
  idleTimeoutMillis?: number;
  /**
   * Milliseconds to wait for a connection before throwing.
   * Default: 5 000 ms.
   */
  connectionTimeoutMillis?: number;
  /**
   * Per-query statement timeout in milliseconds.
   * Passed as a SET option on every acquired client.
   * Default: 30 000 ms.
   */
  statementTimeout?: number;
}

const DEFAULTS: Required<PoolOptions> = {
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  statementTimeout: 30_000,
};

function applyDefaults(options: PoolOptions = {}): Required<PoolOptions> {
  return { ...DEFAULTS, ...options };
}

/**
 * Create a read-write pool for admin operations (migrations, loaders,
 * introspection, embedding indexing).
 */
export function createPool(
  connectionString: string,
  options: PoolOptions = {},
): InstanceType<typeof Pool> {
  return buildPool(connectionString, options, []);
}

/**
 * Create a read-only pool for the executor stage.
 * Connect it as the read-only role. On top of the role's grants, every
 * session defaults to read-only transactions, so writes fail even if the
 * connection string points at a more privileged role.
 */
export function createReadonlyPool(
  connectionString: string,
  options: PoolOptions = {},
): InstanceType<typeof Pool> {
  return buildPool(connectionString, options, ["-c default_transaction_read_only=on"]);
}

function buildPool(
  connectionString: string,
  options: PoolOptions,
  extraSessionOptions: string[],
): InstanceType<typeof Pool> {
  const opts = applyDefaults(options);
  return new Pool({
    connectionString,
    max: opts.max,
    idleTimeoutMillis: opts.idleTimeoutMillis,
    connectionTimeoutMillis: opts.connectionTimeoutMillis,
    options: [`-c statement_timeout=${opts.statementTimeout}`, ...extraSessionOptions].join(" "),
  });
}
