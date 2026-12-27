/**
 * Retriever
 *
 * Two responsibilities:
 *
 *  1. indexSchema() — converts an IntrospectedSchema into text descriptions,
 *     embeds them via an EmbeddingProvider, and upserts the results into the
 *     schema_embeddings table.  Safe to run repeatedly (idempotent via ON
 *     CONFLICT ... DO UPDATE).
 *
 *  2. retrieve() — embeds a natural-language question and performs a pgvector
 *     cosine similarity search against schema_embeddings, returning the
 *     top-K most relevant schema chunks.
 */

import type { Pool } from "pg";
import type { EmbeddingProvider } from "../embeddings/types.js";
import type { IntrospectedSchema, IntrospectedTable } from "../introspector/index.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type SchemaObjectType = "table" | "column";

export interface RetrievedSchemaChunk {
  /** Row id from schema_embeddings. */
  id: string;
  /** The type of schema object this chunk describes. */
  objectType: SchemaObjectType;
  /**
   * Stable reference for the object.
   * Tables:  "{schema}.{table}"
   * Columns: "{schema}.{table}.{column}"
   */
  objectRef: string;
  /** The text that was embedded (useful for debugging / prompt building). */
  content: string;
  /** Cosine similarity score in [0, 1]. Higher is more relevant. */
  score: number;
}

export interface IndexSchemaResult {
  /** Total rows upserted into schema_embeddings. */
  rowsUpserted: number;
  /** Rows removed by `prune` (0 when pruning is off). */
  rowsDeleted: number;
  /** Total tokens consumed by embedding calls. */
  totalTokens: number;
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface IndexSchemaOptions {
  /**
   * If true, re-embed and overwrite entries even if they already exist.
   * Default: false (upsert only updates the embedding + content).
   */
  force?: boolean;
  /**
   * Only index these tables, as "schema.table" refs. Use this to keep
   * housekeeping tables (schema_embeddings, pgmigrations, …) out of the
   * index. Throws if a listed table is missing from the schema.
   * Default: every table in the schema.
   */
  tables?: string[];
  /**
   * Delete every schema_embeddings row that was not indexed by this call,
   * in the same transaction. Use when this call indexes the complete set of
   * agent-queryable objects. Default: false.
   */
  prune?: boolean;
}

export interface RetrieveOptions {
  /**
   * Maximum number of results to return.
   * Default: 10.
   */
  topK?: number;
  /**
   * Minimum cosine similarity score (0–1).
   * Results below this threshold are filtered out.
   * Default: 0 (no threshold).
   */
  minScore?: number;
  /**
   * Limit results to specific object types.
   * Default: all types.
   */
  objectTypes?: SchemaObjectType[];
}

// ---------------------------------------------------------------------------
// Text description generation
// ---------------------------------------------------------------------------

/**
 * Generate a human-readable description of a table suitable for embedding.
 * Includes: schema/table name, type, row estimate, comment, and a column
 * summary with types, nullability, PK/FK annotations.
 */
export function describeTable(table: IntrospectedTable): string {
  const type = table.tableType === "view" ? "VIEW" : "TABLE";
  const rowHint =
    table.estimatedRowCount >= 0
      ? `, ~${table.estimatedRowCount.toLocaleString()} rows`
      : "";
  const header = `${type} ${table.schema}.${table.name}${rowHint}`;
  const comment = table.comment ? ` — ${table.comment}` : "";

  const colSummary = table.columns
    .map((c) => {
      const parts: string[] = [c.name, c.dataType];
      if (!c.isNullable) parts.push("NOT NULL");
      if (c.isPrimaryKey) parts.push("PK");
      const fk = table.foreignKeys.find((fk) => fk.columns.includes(c.name));
      if (fk) parts.push(`FK→${fk.referencedSchema}.${fk.referencedTable}.${fk.referencedColumns[0]}`);
      if (c.comment) parts.push(`(${c.comment})`);
      return parts.join(" ");
    })
    .join(", ");

  return `${header}${comment}. Columns: ${colSummary}.`;
}

/**
 * Generate a human-readable description of a single column suitable for
 * embedding.  Includes table context, type info, PK/FK annotations, and
 * comment.
 */
export function describeColumn(
  table: IntrospectedTable,
  columnIndex: number,
): string {
  const col = table.columns[columnIndex]!;
  const nullable = col.isNullable ? "nullable" : "NOT NULL";
  const pkNote = col.isPrimaryKey ? " PRIMARY KEY" : "";
  const fk = table.foreignKeys.find((fk) => fk.columns.includes(col.name));
  const fkNote = fk
    ? ` References ${fk.referencedSchema}.${fk.referencedTable}(${fk.referencedColumns[0]}).`
    : "";
  const commentNote = col.comment ? ` ${col.comment}.` : "";
  const defaultNote =
    col.defaultValue && !col.defaultValue.startsWith("nextval")
      ? ` Default: ${col.defaultValue}.`
      : "";

  return (
    `Column ${table.schema}.${table.name}.${col.name}: ` +
    `${col.dataType}${pkNote}, ${nullable}.` +
    `${fkNote}${commentNote}${defaultNote} ` +
    `Part of table ${table.schema}.${table.name}.`
  ).trim();
}

// ---------------------------------------------------------------------------
// indexSchema
// ---------------------------------------------------------------------------

/**
 * Embed an IntrospectedSchema and upsert the results into schema_embeddings.
 *
 * Generates one chunk per table and one chunk per column, embeds them all
 * in batches via the provider, then bulk-upserts into the DB.
 */
export async function indexSchema(
  pool: Pool,
  schema: IntrospectedSchema,
  provider: EmbeddingProvider,
  options: IndexSchemaOptions = {},
): Promise<IndexSchemaResult> {
  const tables = selectTables(schema, options.tables);

  if (tables.length === 0) {
    return { rowsUpserted: 0, rowsDeleted: 0, totalTokens: 0 };
  }

  // Build all (objectType, objectRef, content) tuples
  const chunks: Array<{ objectType: SchemaObjectType; objectRef: string; content: string }> = [];

  for (const table of tables) {
    chunks.push({
      objectType: "table",
      objectRef: `${table.schema}.${table.name}`,
      content: describeTable(table),
    });

    for (let i = 0; i < table.columns.length; i++) {
      const col = table.columns[i]!;
      chunks.push({
        objectType: "column",
        objectRef: `${table.schema}.${table.name}.${col.name}`,
        content: describeColumn(table, i),
      });
    }
  }

  // Embed all content strings (provider handles its own batching)
  const texts = chunks.map((c) => c.content);
  const embeddingResult = await provider.embed(texts, "document");

  // Upsert into schema_embeddings
  const client = await pool.connect();
  let rowsUpserted = 0;
  let rowsDeleted = 0;
  try {
    await client.query("BEGIN");

    if (options.prune) {
      const deleted = await client.query(
        `DELETE FROM schema_embeddings WHERE NOT (object_ref = ANY($1::text[]))`,
        [chunks.map((c) => c.objectRef)],
      );
      rowsDeleted = deleted.rowCount ?? 0;
    }

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]!;
      const vector = embeddingResult.embeddings[i]!;
      const vectorLiteral = `[${vector.join(",")}]`;

      await client.query(
        `INSERT INTO schema_embeddings (object_type, object_ref, content, embedding)
         VALUES ($1, $2, $3, $4::vector)
         ON CONFLICT (object_type, object_ref)
         DO UPDATE SET
           content   = EXCLUDED.content,
           embedding = EXCLUDED.embedding`,
        [chunk.objectType, chunk.objectRef, chunk.content, vectorLiteral],
      );
      rowsUpserted++;
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  return { rowsUpserted, rowsDeleted, totalTokens: embeddingResult.totalTokens };
}

function selectTables(schema: IntrospectedSchema, allowlist?: string[]): IntrospectedTable[] {
  if (!allowlist) return schema.tables;

  const byRef = new Map(schema.tables.map((t) => [`${t.schema}.${t.name}`, t]));
  const missing = allowlist.filter((ref) => !byRef.has(ref));
  if (missing.length > 0) {
    throw new Error(`indexSchema: tables not found in schema: ${missing.join(", ")}`);
  }
  return allowlist.map((ref) => byRef.get(ref)!);
}

// ---------------------------------------------------------------------------
// retrieve
// ---------------------------------------------------------------------------

interface EmbeddingRow {
  id: string;
  object_type: SchemaObjectType;
  object_ref: string;
  content: string;
  score: number;
}

/**
 * Embed a natural-language question and return the most relevant schema
 * chunks from schema_embeddings, ranked by cosine similarity.
 */
export async function retrieve(
  pool: Pool,
  question: string,
  provider: EmbeddingProvider,
  options: RetrieveOptions = {},
): Promise<RetrievedSchemaChunk[]> {
  const { topK = 10, minScore = 0, objectTypes } = options;

  const embeddingResult = await provider.embed([question], "query");
  const vector = embeddingResult.embeddings[0]!;
  const vectorLiteral = `[${vector.join(",")}]`;

  const typeFilter =
    objectTypes && objectTypes.length > 0
      ? `AND object_type = ANY($3::text[])`
      : "";

  const params: unknown[] = [vectorLiteral, topK];
  if (objectTypes && objectTypes.length > 0) params.push(objectTypes);

  const result = await pool.query<EmbeddingRow>(
    `SELECT
       id,
       object_type,
       object_ref,
       content,
       1 - (embedding <=> $1::vector) AS score
     FROM schema_embeddings
     WHERE 1 - (embedding <=> $1::vector) >= ${minScore}
     ${typeFilter}
     ORDER BY embedding <=> $1::vector
     LIMIT $2`,
    params,
  );

  return result.rows.map((row) => ({
    id: row.id,
    objectType: row.object_type,
    objectRef: row.object_ref,
    content: row.content,
    score: Number(row.score),
  }));
}
