/**
 * CLI configuration loader.
 *
 * Reads connection strings and API keys from environment variables,
 * constructs pg pools and a VoyageEmbeddingProvider, and returns a
 * ready-to-use OrchestratorConfig.
 *
 * Environment variables:
 *   DATABASE_URL          — required. read-write connection string.
 *   DATABASE_READONLY_URL — required. read-only connection string (pgsage_readonly
 *                           role). There is no fallback to DATABASE_URL.
 *   VOYAGE_API_KEY        — required. Voyage AI API key.
 *   ANTHROPIC_API_KEY     — required. Anthropic API key (read by Mastra).
 */

import {
  createPool,
  createReadonlyPool,
  VoyageEmbeddingProvider,
  type OrchestratorConfig,
} from "@pgsage/core";

export interface CliConfig {
  agentConfig: OrchestratorConfig;
  /** Close both pools when done. */
  cleanup: () => Promise<void>;
}

export interface CliOptions {
  model?: string;
  topK?: number;
  rowLimit?: number;
}

/**
 * Load CLI configuration from environment variables.
 * Throws with a human-readable message if a required variable is missing.
 */
export function loadConfig(options: CliOptions = {}): CliConfig {
  const databaseUrl = requireEnv("DATABASE_URL");
  const readonlyUrl = requireEnv("DATABASE_READONLY_URL");
  const voyageApiKey = requireEnv("VOYAGE_API_KEY");
  requireEnv("ANTHROPIC_API_KEY"); // validated here; Mastra reads it from env

  const pool = createPool(databaseUrl, { max: 3 });
  const readonlyPool = createReadonlyPool(readonlyUrl, { max: 3 });

  const embedder = new VoyageEmbeddingProvider({ apiKey: voyageApiKey });

  const agentConfig: OrchestratorConfig = {
    pool,
    readonlyPool,
    embedder,
    model: options.model,
    topK: options.topK,
    rowLimit: options.rowLimit,
  };

  const cleanup = async (): Promise<void> => {
    await Promise.allSettled([pool.end(), readonlyPool.end()]);
  };

  return { agentConfig, cleanup };
}

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(
      `Missing required environment variable: ${name}\n` +
        `Set it in your shell or in a .env file and use --env-file.`,
    );
  }
  return val;
}
