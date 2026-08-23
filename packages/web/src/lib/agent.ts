/**
 * Singleton SDK agent.
 *
 * Lazily initialises pg pools + VoyageEmbeddingProvider + createAgent on the
 * first call to getAgent(). The instance is stored on globalThis so it
 * survives Next.js HMR in development (standard Next.js pattern for
 * long-lived resources like database pools).
 *
 * All env vars are server-only — never prefixed with NEXT_PUBLIC_.
 */

import {
  createAgent,
  createPool,
  createReadonlyPool,
  VoyageEmbeddingProvider,
  type Agent,
} from "@pgsage/core";

interface AgentSingleton {
  agent: Agent;
}

const GLOBAL_KEY = Symbol.for("pgsage-agent");

function createSingleton(): AgentSingleton {
  const databaseUrl = requireEnv("DATABASE_URL");
  const readonlyUrl = process.env["DATABASE_READONLY_URL"] ?? databaseUrl;
  const voyageApiKey = requireEnv("VOYAGE_API_KEY");
  requireEnv("ANTHROPIC_API_KEY"); // validated here; Mastra reads from env

  const pool = createPool(databaseUrl, { max: 5 });
  const readonlyPool = createReadonlyPool(readonlyUrl, { max: 5 });
  const embedder = new VoyageEmbeddingProvider({ apiKey: voyageApiKey });

  const agent = createAgent({ pool, readonlyPool, embedder });

  return { agent };
}

/**
 * Returns the singleton pgsage Agent. Throws on first call if required env
 * vars are missing.
 */
export function getAgent(): Agent {
  const g = globalThis as unknown as Record<symbol, AgentSingleton | undefined>;
  let singleton = g[GLOBAL_KEY];
  if (!singleton) {
    singleton = createSingleton();
    g[GLOBAL_KEY] = singleton;
  }
  return singleton.agent;
}

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(
      `Missing required environment variable: ${name}. ` +
        `Set it in .env at the project root (Next.js loads it automatically).`,
    );
  }
  return val;
}
