/**
 * Runner — orchestrates the eval loop.
 *
 * For each question:
 *   1. Pre-fetch spot-check ground-truth rows from the DB
 *   2. Call agent.query() and capture wall-clock duration
 *   3. Call grade() to score the result
 *   4. Accumulate into a Scoreboard
 *
 * Runs questions sequentially to avoid Voyage/Anthropic rate limits and
 * to keep the progress log readable.
 */

import type pg from "pg";
import { orchestrator } from "@pgsage/core";
import { grade, collectSpotCheckSqls, normalizeSql } from "./grader.js";
import type {
  EvalQuestion,
  EvalResult,
  Scoreboard,
  ScoreboardMetrics,
} from "./types.js";

type QueryResponse = Awaited<
  ReturnType<ReturnType<typeof orchestrator.createAgent>["query"]>
>;
type OrchestratorConfig = Parameters<typeof orchestrator.createAgent>[0];

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface RunnerConfig {
  pool: InstanceType<typeof pg.Pool>;
  readonlyPool: InstanceType<typeof pg.Pool>;
  embedder: OrchestratorConfig["embedder"];
  /** Model string passed to the planner. Default: "anthropic/claude-sonnet-4-6" */
  model?: string;
  /** Number of schema chunks to retrieve. Default: 10. */
  topK?: number;
  /** Maximum self-correction retries. Default: 3. */
  maxRetries?: number;
  /** Per-query statement timeout in ms. Default: 30_000. */
  statementTimeout?: number;
  /** Maximum rows returned by the executor. Default: 500. */
  rowLimit?: number;
  /** Called after each question completes. Use for progress reporting. */
  onProgress?: (result: EvalResult, index: number, total: number) => void;
}

export async function runEval(
  questions: EvalQuestion[],
  config: RunnerConfig,
): Promise<Scoreboard> {
  const timestamp = new Date().toISOString();
  const model = config.model ?? "anthropic/claude-sonnet-4-6";

  const agent = orchestrator.createAgent({
    pool: config.pool,
    readonlyPool: config.readonlyPool,
    embedder: config.embedder,
    model,
    topK: config.topK,
    maxRetries: config.maxRetries,
    statementTimeout: config.statementTimeout,
    rowLimit: config.rowLimit,
  });

  const results: EvalResult[] = [];

  for (let i = 0; i < questions.length; i++) {
    const question = questions[i]!;
    const result = await runOne(question, agent, config.pool);
    results.push(result);
    config.onProgress?.(result, i + 1, questions.length);
  }

  return buildScoreboard(timestamp, model, results);
}

// ---------------------------------------------------------------------------
// Internal: run a single question
// ---------------------------------------------------------------------------

async function runOne(
  question: EvalQuestion,
  agent: ReturnType<typeof orchestrator.createAgent>,
  pool: InstanceType<typeof pg.Pool>,
): Promise<EvalResult> {
  // Pre-fetch all spot-check ground-truth rows needed for this question
  const spotCheckRows = await prefetchSpotChecks(question, pool);

  let response: QueryResponse | null = null;
  let error: string | null = null;
  const start = Date.now();

  try {
    response = await agent.query(question.question);
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  const durationMs = Date.now() - start;
  const gradeResult = grade(question, response, error, spotCheckRows);

  return {
    id: question.id,
    question: question.question,
    category: question.category,
    status: gradeResult.status,
    durationMs,
    sql: response?.sql ?? null,
    assumptions: response?.assumptions ?? [],
    rowCount: response?.rowCount ?? 0,
    retries: response?.attempts.length ?? 0,
    error,
    validationDetails: gradeResult.details,
  };
}

// ---------------------------------------------------------------------------
// Internal: pre-fetch spot-check SQL ground truth from the DB
// ---------------------------------------------------------------------------

async function prefetchSpotChecks(
  question: EvalQuestion,
  pool: InstanceType<typeof pg.Pool>,
): Promise<Map<string, Record<string, unknown>[]>> {
  const sqls = collectSpotCheckSqls(question.validation);
  const map = new Map<string, Record<string, unknown>[]>();

  for (const sql of sqls) {
    try {
      const result = await pool.query(sql);
      map.set(
        normalizeSql(sql),
        result.rows as Record<string, unknown>[],
      );
    } catch {
      // Store empty array — grader will report it as an error
      map.set(normalizeSql(sql), []);
    }
  }

  return map;
}

// ---------------------------------------------------------------------------
// Internal: compute aggregate metrics and build Scoreboard
// ---------------------------------------------------------------------------

function buildScoreboard(
  timestamp: string,
  model: string,
  results: EvalResult[],
): Scoreboard {
  const total = results.length;
  const passed = results.filter((r) => r.status === "pass").length;
  const failed = results.filter((r) => r.status === "fail").length;
  const errored = results.filter((r) => r.status === "error").length;

  // Execution success rate: agent produced SQL that ran (not an error)
  const executionSuccesses = results.filter((r) => r.status !== "error").length;
  const executionSuccessRate = total > 0 ? executionSuccesses / total : 0;

  // Result correctness: passed validation
  const resultCorrectnessRate = total > 0 ? passed / total : 0;

  // Assumption accuracy: of ambiguous questions, % that surfaced ≥1 assumption
  const ambiguousResults = results.filter((r) => r.category === "ambiguous");
  const ambiguousWithAssumptions = ambiguousResults.filter(
    (r) => r.assumptions.length > 0,
  ).length;
  const assumptionAccuracyRate =
    ambiguousResults.length > 0
      ? ambiguousWithAssumptions / ambiguousResults.length
      : NaN;

  // Self-correction recovery rate: of questions that retried, % that recovered
  const retriedResults = results.filter((r) => r.retries > 0);
  const retriedAndPassed = retriedResults.filter(
    (r) => r.status === "pass",
  ).length;
  const selfCorrectionRecoveryRate =
    retriedResults.length > 0
      ? retriedAndPassed / retriedResults.length
      : NaN;

  // Duration stats
  const durations = results.map((r) => r.durationMs).sort((a, b) => a - b);
  const avgDurationMs =
    durations.length > 0
      ? durations.reduce((s, d) => s + d, 0) / durations.length
      : 0;
  const medianDurationMs =
    durations.length > 0
      ? (durations[Math.floor(durations.length / 2)] ?? 0)
      : 0;

  const metrics: ScoreboardMetrics = {
    executionSuccessRate,
    resultCorrectnessRate,
    assumptionAccuracyRate,
    selfCorrectionRecoveryRate,
    avgDurationMs,
    medianDurationMs,
  };

  return {
    timestamp,
    model,
    totalQuestions: total,
    passed,
    failed,
    errored,
    metrics,
    results,
  };
}
