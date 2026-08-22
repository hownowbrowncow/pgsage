import type { MigrationBuilder } from "node-pg-migrate";

export const shorthands = undefined;

export async function up(pgm: MigrationBuilder): Promise<void> {
  pgm.createExtension("vector", { ifNotExists: true });
  pgm.createExtension("pgcrypto", { ifNotExists: true });

  // Geography dimension — state + county granularity in v1.
  pgm.createTable("geography", {
    geo_id: { type: "text", notNull: true, primaryKey: true },
    state_fips: { type: "text", notNull: true },
    county_fips: { type: "text" },
    state_name: { type: "text", notNull: true },
    county_name: { type: "text" },
    level: { type: "text", notNull: true }, // 'state' | 'county'
  });
  pgm.createIndex("geography", "level");
  pgm.createIndex("geography", ["state_fips", "county_fips"]);

  // Variable crosswalk — the schema-ambiguity stress test (cryptic ACS
  // variable codes mapped to human-readable labels).
  pgm.createTable("variables", {
    variable_code: { type: "text", notNull: true, primaryKey: true }, // e.g. 'B19013_001E'
    label: { type: "text", notNull: true }, // e.g. 'Median household income'
    concept: { type: "text" }, // e.g. 'Median Household Income in the Past 12 Months'
    category: { type: "text" }, // income | housing | employment | demographics
  });
  pgm.createIndex("variables", "category");

  // Long-format estimates.
  pgm.createTable("estimates", {
    geo_id: {
      type: "text",
      notNull: true,
      references: "geography",
      onDelete: "CASCADE",
    },
    variable_code: {
      type: "text",
      notNull: true,
      references: "variables",
      onDelete: "CASCADE",
    },
    estimate: { type: "numeric" },
    margin_error: { type: "numeric" },
  });
  pgm.addConstraint("estimates", "estimates_pkey", {
    primaryKey: ["geo_id", "variable_code"],
  });
  pgm.createIndex("estimates", "variable_code");

  // Embeddings for retrieval (pgvector). 1536 dims matches OpenAI/most
  // common embedding model output size; revisit if we standardize on a
  // different embedding model.
  pgm.createTable("schema_embeddings", {
    id: {
      type: "uuid",
      notNull: true,
      primaryKey: true,
      default: pgm.func("gen_random_uuid()"),
    },
    object_type: { type: "text", notNull: true }, // 'table' | 'variable' | 'column'
    object_ref: { type: "text", notNull: true }, // variable_code or table name
    content: { type: "text", notNull: true }, // text that was embedded
    embedding: { type: "vector(1536)" },
  });
  pgm.createIndex("schema_embeddings", "object_type");
  pgm.createIndex("schema_embeddings", "object_ref");
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.dropTable("schema_embeddings");
  pgm.dropTable("estimates");
  pgm.dropTable("variables");
  pgm.dropTable("geography");
}
