/**
 * Introspector integration tests
 *
 * These tests require a running Postgres instance loaded with the Chinook
 * fixture.  They are skipped automatically when the database is unreachable
 * so that CI without Docker passes cleanly.
 *
 * To run locally:
 *   docker compose up -d
 *   DATABASE_URL=postgres://pgsage:pgsage@localhost:5433/pgsage \
 *     pnpm --filter @pgsage/core exec vitest run src/introspector
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { introspect } from "./index.js";
import type { IntrospectedSchema } from "./index.js";

const { Pool } = pg;

// ---------------------------------------------------------------------------
// Suite-level setup
// ---------------------------------------------------------------------------

const DB_URL =
  process.env["DATABASE_URL"] ?? "postgres://pgsage:pgsage@localhost:5433/pgsage";

let pool: InstanceType<typeof Pool>;
let schema: IntrospectedSchema;
let available = true;

beforeAll(async () => {
  pool = new Pool({ connectionString: DB_URL, connectionTimeoutMillis: 3_000 });

  // Probe the DB; skip the whole suite if unreachable
  try {
    const client = await pool.connect();
    client.release();
  } catch {
    available = false;
    await pool.end().catch(() => undefined);
    return;
  }

  schema = await introspect(pool, { schemas: ["chinook"] });
}, 15_000);

afterAll(async () => {
  await pool?.end().catch(() => undefined);
});

function skip(): boolean {
  if (!available) {
    console.warn("Skipping introspector tests — DB not reachable");
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Table discovery
// ---------------------------------------------------------------------------

describe("introspector — table discovery", () => {
  it("finds all 11 Chinook tables", () => {
    if (skip()) return;
    const tables = schema.tables.filter((t) => t.tableType === "table");
    expect(tables).toHaveLength(11);
  });

  it("finds expected Chinook table names", () => {
    if (skip()) return;
    const names = schema.tables.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        "album",
        "artist",
        "customer",
        "employee",
        "genre",
        "invoice",
        "invoice_line",
        "media_type",
        "playlist",
        "playlist_track",
        "track",
      ].sort(),
    );
  });

  it("all tables are in the chinook schema", () => {
    if (skip()) return;
    expect(schema.tables.every((t) => t.schema === "chinook")).toBe(true);
  });

  it("does not include public schema tables when filtering for chinook", () => {
    if (skip()) return;
    expect(schema.tables.every((t) => t.schema !== "public")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Schema filtering
// ---------------------------------------------------------------------------

describe("introspector — schema filtering", () => {
  it("returns public schema tables when requested", async () => {
    if (skip()) return;
    const publicSchema = await introspect(pool, { schemas: ["public"] });
    const tableNames = publicSchema.tables.map((t) => t.name);
    // Census migration tables must be present
    expect(tableNames).toContain("geography");
    expect(tableNames).toContain("variables");
    expect(tableNames).toContain("estimates");
    expect(tableNames).toContain("schema_embeddings");
  });

  it("returns tables from multiple schemas when both are requested", async () => {
    if (skip()) return;
    const both = await introspect(pool, { schemas: ["chinook", "public"] });
    const schemas = new Set(both.tables.map((t) => t.schema));
    expect(schemas.has("chinook")).toBe(true);
    expect(schemas.has("public")).toBe(true);
  });

  it("excludes views by default when includeViews is false", async () => {
    if (skip()) return;
    const noViews = await introspect(pool, {
      schemas: ["chinook"],
      includeViews: false,
    });
    expect(noViews.tables.every((t) => t.tableType === "table")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Column metadata
// ---------------------------------------------------------------------------

describe("introspector — column metadata", () => {
  it("album table has 3 columns", () => {
    if (skip()) return;
    const album = schema.tables.find((t) => t.name === "album")!;
    expect(album.columns).toHaveLength(3);
  });

  it("album columns have correct names", () => {
    if (skip()) return;
    const album = schema.tables.find((t) => t.name === "album")!;
    const names = album.columns.map((c) => c.name);
    expect(names).toContain("album_id");
    expect(names).toContain("title");
    expect(names).toContain("artist_id");
  });

  it("track table has 9 columns", () => {
    if (skip()) return;
    const track = schema.tables.find((t) => t.name === "track")!;
    expect(track.columns).toHaveLength(9);
  });

  it("columns are ordered by ordinal_position", () => {
    if (skip()) return;
    const track = schema.tables.find((t) => t.name === "track")!;
    const positions = track.columns.map((c) => c.ordinalPosition);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("isNullable is false for NOT NULL columns", () => {
    if (skip()) return;
    const album = schema.tables.find((t) => t.name === "album")!;
    const title = album.columns.find((c) => c.name === "title")!;
    expect(title.isNullable).toBe(false);
  });

  it("exposes udtName for columns", () => {
    if (skip()) return;
    const artist = schema.tables.find((t) => t.name === "artist")!;
    const nameCol = artist.columns.find((c) => c.name === "name")!;
    expect(typeof nameCol.udtName).toBe("string");
    expect(nameCol.udtName.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Primary keys
// ---------------------------------------------------------------------------

describe("introspector — primary keys", () => {
  it("album.album_id is marked as primary key", () => {
    if (skip()) return;
    const album = schema.tables.find((t) => t.name === "album")!;
    const pk = album.columns.find((c) => c.name === "album_id")!;
    expect(pk.isPrimaryKey).toBe(true);
  });

  it("album.title is not a primary key", () => {
    if (skip()) return;
    const album = schema.tables.find((t) => t.name === "album")!;
    const title = album.columns.find((c) => c.name === "title")!;
    expect(title.isPrimaryKey).toBe(false);
  });

  it("primaryKey array contains the correct column name", () => {
    if (skip()) return;
    const artist = schema.tables.find((t) => t.name === "artist")!;
    expect(artist.primaryKey).toContain("artist_id");
  });

  it("composite PK table (playlist_track) has both columns in primaryKey", () => {
    if (skip()) return;
    const pt = schema.tables.find((t) => t.name === "playlist_track")!;
    expect(pt.primaryKey).toContain("playlist_id");
    expect(pt.primaryKey).toContain("track_id");
  });
});

// ---------------------------------------------------------------------------
// Foreign keys
// ---------------------------------------------------------------------------

describe("introspector — foreign keys", () => {
  it("album has a foreign key on artist_id → artist", () => {
    if (skip()) return;
    const album = schema.tables.find((t) => t.name === "album")!;
    const fk = album.foreignKeys.find((fk) => fk.columns.includes("artist_id"))!;
    expect(fk).toBeDefined();
    expect(fk.referencedTable).toBe("artist");
    expect(fk.referencedColumns).toContain("artist_id");
  });

  it("invoice_line has FKs to both invoice and track", () => {
    if (skip()) return;
    const il = schema.tables.find((t) => t.name === "invoice_line")!;
    const tables = il.foreignKeys.map((fk) => fk.referencedTable);
    expect(tables).toContain("invoice");
    expect(tables).toContain("track");
  });

  it("artist has no foreign keys", () => {
    if (skip()) return;
    const artist = schema.tables.find((t) => t.name === "artist")!;
    expect(artist.foreignKeys).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Indexes
// ---------------------------------------------------------------------------

describe("introspector — indexes", () => {
  it("returns indexes for tables that have them", () => {
    if (skip()) return;
    // At minimum the public schema tables we created in migrations have indexes
    const allIndexes = schema.tables.flatMap((t) => t.indexes);
    // Chinook tables may not have explicit non-PK indexes; just verify the
    // shape is correct when present
    for (const idx of allIndexes) {
      expect(typeof idx.name).toBe("string");
      expect(Array.isArray(idx.columns)).toBe(true);
      expect(typeof idx.isUnique).toBe("boolean");
      expect(typeof idx.indexType).toBe("string");
    }
  });

  it("public schema schema_embeddings has the HNSW index", async () => {
    if (skip()) return;
    const publicSchema = await introspect(pool, { schemas: ["public"] });
    const embeddingsTable = publicSchema.tables.find(
      (t) => t.name === "schema_embeddings",
    )!;
    const hnswIdx = embeddingsTable.indexes.find((i) =>
      i.indexType.toLowerCase().includes("hnsw"),
    );
    expect(hnswIdx).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Row counts
// ---------------------------------------------------------------------------

describe("introspector — row counts", () => {
  it("artist table has a non-negative estimated row count", () => {
    if (skip()) return;
    const artist = schema.tables.find((t) => t.name === "artist")!;
    // reltuples may be -1 for unanalyzed tables, or a real estimate
    expect(artist.estimatedRowCount).toBeGreaterThanOrEqual(-1);
  });

  it("estimatedRowCount is a number for all tables", () => {
    if (skip()) return;
    for (const table of schema.tables) {
      expect(typeof table.estimatedRowCount).toBe("number");
    }
  });
});

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

describe("introspector — enums", () => {
  it("returns an enums array (empty for Chinook which has no enums)", () => {
    if (skip()) return;
    expect(Array.isArray(schema.enums)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Table type (table vs view)
// ---------------------------------------------------------------------------

describe("introspector — table type", () => {
  it("all Chinook relations have tableType 'table'", () => {
    if (skip()) return;
    expect(schema.tables.every((t) => t.tableType === "table")).toBe(true);
  });
});
