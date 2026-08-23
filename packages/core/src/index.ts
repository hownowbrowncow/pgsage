// ---------------------------------------------------------------------------
// Namespace exports — power users who need individual stages
// ---------------------------------------------------------------------------
export * as db from "./db/index.js";
export * as embeddings from "./embeddings/index.js";
export * as introspector from "./introspector/index.js";
export * as retriever from "./retriever/index.js";
export * as planner from "./planner/index.js";
export * as validator from "./validator/index.js";
export * as estimator from "./estimator/index.js";
export * as executor from "./executor/index.js";
export * as corrector from "./corrector/index.js";
export * as explainer from "./explainer/index.js";
export * as orchestrator from "./orchestrator/index.js";

// ---------------------------------------------------------------------------
// Primary public API — direct top-level exports for SDK consumers
// ---------------------------------------------------------------------------

// Agent factory — the main entrypoint
export { createAgent } from "./orchestrator/index.js";
export type {
  OrchestratorConfig,
  QueryResponse,
  QueryOptions,
  Agent,
} from "./orchestrator/index.js";

// Display hint type (used by QueryResponse and the web UI)
export type { DisplayHint } from "./planner/index.js";

// Connection pools
export { createPool, createReadonlyPool } from "./db/index.js";
export type { PoolOptions } from "./db/index.js";

// Embedding provider
export { VoyageEmbeddingProvider } from "./embeddings/index.js";
export type {
  EmbeddingProvider,
  VoyageConfig,
  VoyageModel,
} from "./embeddings/index.js";
