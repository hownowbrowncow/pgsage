import type { MigrationBuilder } from "node-pg-migrate";

export const shorthands = undefined;

export async function up(pgm: MigrationBuilder): Promise<void> {
  // Unique constraint on (object_type, object_ref) — required for idempotent
  // upserts in the retriever's indexSchema().
  pgm.addConstraint("schema_embeddings", "schema_embeddings_object_type_object_ref_key", {
    unique: ["object_type", "object_ref"],
  });

  // Voyage 4-series default dimension is 1024.  The original migration used
  // 1536 (OpenAI compat).  Drop + re-add the column so the type change is
  // clean (ALTER COLUMN TYPE requires a USING cast which node-pg-migrate
  // doesn't expose cleanly for vector types).
  pgm.dropColumn("schema_embeddings", "embedding");
  pgm.addColumn("schema_embeddings", {
    embedding: { type: "vector(1024)" },
  });

  // HNSW index for fast approximate nearest-neighbor cosine search.
  // node-pg-migrate's createIndex doesn't support specifying an operator
  // class for custom types, so we use raw SQL.
  pgm.sql(
    `CREATE INDEX schema_embeddings_embedding_hnsw_idx
     ON schema_embeddings
     USING hnsw (embedding vector_cosine_ops)`,
  );
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.sql(`DROP INDEX IF EXISTS schema_embeddings_embedding_hnsw_idx`);
  pgm.dropColumn("schema_embeddings", "embedding");
  pgm.addColumn("schema_embeddings", {
    embedding: { type: "vector(1536)" },
  });
  pgm.dropConstraint(
    "schema_embeddings",
    "schema_embeddings_object_type_object_ref_key",
  );
}
