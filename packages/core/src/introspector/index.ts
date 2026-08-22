/**
 * Introspector
 *
 * Crawls information_schema and pg_catalog to produce a fully-typed
 * IntrospectedSchema describing every table, view, column, constraint,
 * index, and enum in the target database.
 *
 * All queries run as a single-client transaction (READ ONLY) to give a
 * consistent snapshot.  The introspector is deliberately read-only and
 * dataset-agnostic — it works against any Postgres database (Chinook,
 * Census schema, arbitrary user schemas, etc.).
 */

import type { Pool, PoolClient } from "pg";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface IntrospectedColumn {
  /** Column name. */
  name: string;
  /** SQL data type as returned by information_schema (e.g. 'character varying'). */
  dataType: string;
  /** Underlying pg type name (e.g. 'varchar', 'int4', 'uuid'). */
  udtName: string;
  /** True if the column allows NULL values. */
  isNullable: boolean;
  /** Column default expression, or null if none. */
  defaultValue: string | null;
  /** 1-based position in the table definition. */
  ordinalPosition: number;
  /** True if this column is part of the table's primary key. */
  isPrimaryKey: boolean;
  /** COMMENT ON COLUMN value, or null. */
  comment: string | null;
}

export interface ForeignKey {
  /** Constraint name. */
  constraintName: string;
  /** Columns in this table that form the FK (in key order). */
  columns: string[];
  /** Schema of the referenced table. */
  referencedSchema: string;
  /** Name of the referenced table. */
  referencedTable: string;
  /** Columns in the referenced table (parallel to columns[]). */
  referencedColumns: string[];
}

export interface UniqueConstraint {
  /** Constraint name. */
  name: string;
  /** Columns covered by the constraint (in key order). */
  columns: string[];
}

export interface CheckConstraint {
  /** Constraint name. */
  name: string;
  /** The CHECK expression as stored in pg_catalog. */
  expression: string;
}

export interface Index {
  /** Index name. */
  name: string;
  /** Columns covered by the index (in index order). */
  columns: string[];
  /** True if this is a unique index. */
  isUnique: boolean;
  /** Index access method: 'btree', 'hash', 'gin', 'gist', 'hnsw', etc. */
  indexType: string;
}

export interface EnumType {
  /** Enum type name. */
  name: string;
  /** Schema the type belongs to. */
  schema: string;
  /** Enum labels in sort order. */
  values: string[];
}

export interface IntrospectedTable {
  /** Table (or view) name. */
  name: string;
  /** Schema name. */
  schema: string;
  /** 'table' or 'view'. */
  tableType: "table" | "view";
  /** All columns, ordered by ordinal_position. */
  columns: IntrospectedColumn[];
  /** Column names that form the primary key (empty for views). */
  primaryKey: string[];
  /** Foreign key constraints defined on this table. */
  foreignKeys: ForeignKey[];
  /** Non-PK indexes (primary key index is not included). */
  indexes: Index[];
  /** UNIQUE constraints (excluding primary key). */
  uniqueConstraints: UniqueConstraint[];
  /** CHECK constraints (NOT NULL checks excluded — they appear in isNullable). */
  checkConstraints: CheckConstraint[];
  /**
   * Postgres row estimate from pg_class.reltuples.
   * -1 means the table has never been analyzed (ANALYZE not yet run).
   */
  estimatedRowCount: number;
  /** COMMENT ON TABLE value, or null. */
  comment: string | null;
}

export interface IntrospectedSchema {
  /** All tables and views discovered, sorted schema then name. */
  tables: IntrospectedTable[];
  /** All enum types discovered, sorted schema then name. */
  enums: EnumType[];
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface IntrospectOptions {
  /**
   * Limit introspection to these schema names.
   * If omitted all user schemas are included (pg_catalog, information_schema,
   * pg_toast, and pg_temp_* are always excluded).
   */
  schemas?: string[];
  /**
   * Include views in the result.
   * Default: true.
   */
  includeViews?: boolean;
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * Introspect the target database and return a fully-typed schema description.
 *
 * @param pool    A pg Pool connected to the target database.
 * @param options Filtering options.
 */
export async function introspect(
  pool: Pool,
  options: IntrospectOptions = {},
): Promise<IntrospectedSchema> {
  const client = await pool.connect();
  try {
    return await introspectWithClient(client, options);
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// Internal implementation
// ---------------------------------------------------------------------------

const SYSTEM_SCHEMAS = [
  "pg_catalog",
  "information_schema",
  "pg_toast",
  "pg_temp",
];

async function introspectWithClient(
  client: PoolClient,
  options: IntrospectOptions,
): Promise<IntrospectedSchema> {
  const { schemas, includeViews = true } = options;

  await client.query("BEGIN TRANSACTION READ ONLY");
  try {
    // Determine the set of schemas to introspect
    const schemaFilter = await resolveSchemas(client, schemas);
    const tableTypes = includeViews
      ? ["BASE TABLE", "VIEW"]
      : ["BASE TABLE"];

    // Run metadata queries sequentially on the single client — pg@8 warns
    // about concurrent queries on one client, and catalog queries are fast
    // enough that sequential is fine.
    const tablesRows = await queryTables(client, schemaFilter, tableTypes);
    const columnsRows = await queryColumns(client, schemaFilter);
    const pkRows = await queryPrimaryKeys(client, schemaFilter);
    const fkRows = await queryForeignKeys(client, schemaFilter);
    const uniqueRows = await queryUniqueConstraints(client, schemaFilter);
    const checkRows = await queryCheckConstraints(client, schemaFilter);
    const indexRows = await queryIndexes(client, schemaFilter);
    const enumRows = await queryEnums(client, schemaFilter);
    const rowCountRows = await queryRowCounts(client, schemaFilter);
    const tableCommentRows = await queryTableComments(client, schemaFilter);
    const columnCommentRows = await queryColumnComments(client, schemaFilter);

    await client.query("COMMIT");

    return assemble({
      tablesRows,
      columnsRows,
      pkRows,
      fkRows,
      uniqueRows,
      checkRows,
      indexRows,
      enumRows,
      rowCountRows,
      tableCommentRows,
      columnCommentRows,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Schema resolution
// ---------------------------------------------------------------------------

async function resolveSchemas(
  client: PoolClient,
  requested: string[] | undefined,
): Promise<string[]> {
  if (requested && requested.length > 0) return requested;

  // All schemas except system ones and pg_temp_* prefixed schemas
  const result = await client.query<{ schema_name: string }>(`
    SELECT schema_name
    FROM information_schema.schemata
    WHERE schema_name NOT IN (${SYSTEM_SCHEMAS.map((s) => `'${s}'`).join(", ")})
      AND schema_name NOT LIKE 'pg_temp_%'
      AND schema_name NOT LIKE 'pg_toast_%'
    ORDER BY schema_name
  `);
  return result.rows.map((r) => r.schema_name);
}

// ---------------------------------------------------------------------------
// Individual metadata queries
// ---------------------------------------------------------------------------

interface TableRow {
  table_schema: string;
  table_name: string;
  table_type: string;
}

async function queryTables(
  client: PoolClient,
  schemas: string[],
  tableTypes: string[],
): Promise<TableRow[]> {
  const result = await client.query<TableRow>(
    `SELECT table_schema, table_name, table_type
     FROM information_schema.tables
     WHERE table_schema = ANY($1)
       AND table_type = ANY($2)
     ORDER BY table_schema, table_name`,
    [schemas, tableTypes],
  );
  return result.rows;
}

interface ColumnRow {
  table_schema: string;
  table_name: string;
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: string;
  column_default: string | null;
  ordinal_position: number;
}

async function queryColumns(client: PoolClient, schemas: string[]): Promise<ColumnRow[]> {
  const result = await client.query<ColumnRow>(
    `SELECT
       c.table_schema,
       c.table_name,
       c.column_name,
       c.data_type,
       c.udt_name,
       c.is_nullable,
       c.column_default,
       c.ordinal_position
     FROM information_schema.columns c
     WHERE c.table_schema = ANY($1)
     ORDER BY c.table_schema, c.table_name, c.ordinal_position`,
    [schemas],
  );
  return result.rows;
}

interface PkRow {
  table_schema: string;
  table_name: string;
  column_name: string;
  ordinal_position: number;
}

async function queryPrimaryKeys(client: PoolClient, schemas: string[]): Promise<PkRow[]> {
  const result = await client.query<PkRow>(
    `SELECT
       tc.table_schema,
       tc.table_name,
       kcu.column_name,
       kcu.ordinal_position
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema    = kcu.table_schema
      AND tc.table_name      = kcu.table_name
     WHERE tc.constraint_type = 'PRIMARY KEY'
       AND tc.table_schema = ANY($1)
     ORDER BY tc.table_schema, tc.table_name, kcu.ordinal_position`,
    [schemas],
  );
  return result.rows;
}

interface FkRow {
  table_schema: string;
  table_name: string;
  constraint_name: string;
  column_name: string;
  key_ordinal: number;
  foreign_table_schema: string;
  foreign_table_name: string;
  foreign_column_name: string;
}

async function queryForeignKeys(client: PoolClient, schemas: string[]): Promise<FkRow[]> {
  const result = await client.query<FkRow>(
    `SELECT
       tc.table_schema,
       tc.table_name,
       tc.constraint_name,
       kcu.column_name,
       kcu.ordinal_position AS key_ordinal,
       ccu.table_schema     AS foreign_table_schema,
       ccu.table_name       AS foreign_table_name,
       ccu.column_name      AS foreign_column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema    = kcu.table_schema
      AND tc.table_name      = kcu.table_name
     JOIN information_schema.referential_constraints rc
       ON tc.constraint_name = rc.constraint_name
      AND tc.table_schema    = rc.constraint_schema
     JOIN information_schema.constraint_column_usage ccu
       ON rc.unique_constraint_name   = ccu.constraint_name
      AND rc.unique_constraint_schema = ccu.table_schema
     WHERE tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_schema = ANY($1)
     ORDER BY tc.table_schema, tc.table_name, tc.constraint_name, kcu.ordinal_position`,
    [schemas],
  );
  return result.rows;
}

interface UniqueRow {
  table_schema: string;
  table_name: string;
  constraint_name: string;
  column_name: string;
  ordinal_position: number;
}

async function queryUniqueConstraints(
  client: PoolClient,
  schemas: string[],
): Promise<UniqueRow[]> {
  const result = await client.query<UniqueRow>(
    `SELECT
       tc.table_schema,
       tc.table_name,
       tc.constraint_name,
       kcu.column_name,
       kcu.ordinal_position
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema    = kcu.table_schema
      AND tc.table_name      = kcu.table_name
     WHERE tc.constraint_type = 'UNIQUE'
       AND tc.table_schema = ANY($1)
     ORDER BY tc.table_schema, tc.table_name, tc.constraint_name, kcu.ordinal_position`,
    [schemas],
  );
  return result.rows;
}

interface CheckRow {
  table_schema: string;
  table_name: string;
  constraint_name: string;
  check_clause: string;
}

async function queryCheckConstraints(
  client: PoolClient,
  schemas: string[],
): Promise<CheckRow[]> {
  // Exclude auto-generated NOT NULL checks (they contain 'IS NOT NULL' and
  // the column name only — a good-enough heuristic for v1).
  const result = await client.query<CheckRow>(
    `SELECT
       tc.table_schema,
       tc.table_name,
       cc.constraint_name,
       cc.check_clause
     FROM information_schema.check_constraints cc
     JOIN information_schema.table_constraints tc
       ON cc.constraint_name   = tc.constraint_name
      AND cc.constraint_schema = tc.table_schema
     WHERE tc.constraint_type = 'CHECK'
       AND tc.table_schema = ANY($1)
       AND cc.check_clause NOT LIKE '%IS NOT NULL%'
     ORDER BY tc.table_schema, tc.table_name, cc.constraint_name`,
    [schemas],
  );
  return result.rows;
}

interface IndexRow {
  table_schema: string;
  table_name: string;
  index_name: string;
  is_unique: boolean;
  index_type: string;
  column_names: string[];
}

async function queryIndexes(client: PoolClient, schemas: string[]): Promise<IndexRow[]> {
  // We join pg_index → pg_class (index) → pg_class (table) → pg_namespace
  // to get the method name and column list.  We exclude PK indexes (those
  // are surfaced via primaryKey[]) and indexes on system columns.
  const result = await client.query<IndexRow>(
    `SELECT
       n.nspname                                          AS table_schema,
       t.relname                                          AS table_name,
       i.relname                                          AS index_name,
       ix.indisunique                                     AS is_unique,
       am.amname                                          AS index_type,
       ARRAY(
         SELECT a.attname
         FROM unnest(ix.indkey) WITH ORDINALITY AS u(attnum, ord)
         JOIN pg_attribute a
           ON a.attrelid = t.oid AND a.attnum = u.attnum
         WHERE u.attnum > 0
         ORDER BY u.ord
       )::text[]                                          AS column_names
     FROM pg_index ix
     JOIN pg_class  i  ON i.oid = ix.indexrelid
     JOIN pg_class  t  ON t.oid = ix.indrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN pg_am am ON am.oid = i.relam
     WHERE n.nspname = ANY($1)
       AND NOT ix.indisprimary
       AND t.relkind IN ('r', 'v', 'm')
     ORDER BY n.nspname, t.relname, i.relname`,
    [schemas],
  );
  return result.rows;
}

interface EnumRow {
  enum_schema: string;
  enum_name: string;
  enum_value: string;
}

async function queryEnums(client: PoolClient, schemas: string[]): Promise<EnumRow[]> {
  const result = await client.query<EnumRow>(
    `SELECT
       n.nspname  AS enum_schema,
       t.typname  AS enum_name,
       e.enumlabel AS enum_value
     FROM pg_type t
     JOIN pg_namespace n ON n.oid = t.typnamespace
     JOIN pg_enum e ON e.enumtypid = t.oid
     WHERE t.typtype = 'e'
       AND n.nspname = ANY($1)
     ORDER BY n.nspname, t.typname, e.enumsortorder`,
    [schemas],
  );
  return result.rows;
}

interface RowCountRow {
  table_schema: string;
  table_name: string;
  row_estimate: number;
}

async function queryRowCounts(
  client: PoolClient,
  schemas: string[],
): Promise<RowCountRow[]> {
  const result = await client.query<RowCountRow>(
    `SELECT
       n.nspname          AS table_schema,
       c.relname          AS table_name,
       c.reltuples::bigint AS row_estimate
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = ANY($1)
       AND c.relkind IN ('r', 'v', 'm', 'p')
     ORDER BY n.nspname, c.relname`,
    [schemas],
  );
  return result.rows;
}

interface TableCommentRow {
  table_schema: string;
  table_name: string;
  comment: string | null;
}

async function queryTableComments(
  client: PoolClient,
  schemas: string[],
): Promise<TableCommentRow[]> {
  const result = await client.query<TableCommentRow>(
    `SELECT
       n.nspname                             AS table_schema,
       c.relname                             AS table_name,
       obj_description(c.oid, 'pg_class')   AS comment
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = ANY($1)
       AND c.relkind IN ('r', 'v', 'm', 'p')
       AND obj_description(c.oid, 'pg_class') IS NOT NULL
     ORDER BY n.nspname, c.relname`,
    [schemas],
  );
  return result.rows;
}

interface ColumnCommentRow {
  table_schema: string;
  table_name: string;
  column_name: string;
  comment: string | null;
}

async function queryColumnComments(
  client: PoolClient,
  schemas: string[],
): Promise<ColumnCommentRow[]> {
  const result = await client.query<ColumnCommentRow>(
    `SELECT
       n.nspname                                       AS table_schema,
       c.relname                                       AS table_name,
       a.attname                                       AS column_name,
       col_description(c.oid, a.attnum)               AS comment
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = ANY($1)
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND col_description(c.oid, a.attnum) IS NOT NULL
     ORDER BY n.nspname, c.relname, a.attnum`,
    [schemas],
  );
  return result.rows;
}

// ---------------------------------------------------------------------------
// Assembly — stitch raw query results into typed output
// ---------------------------------------------------------------------------

interface RawRows {
  tablesRows: TableRow[];
  columnsRows: ColumnRow[];
  pkRows: PkRow[];
  fkRows: FkRow[];
  uniqueRows: UniqueRow[];
  checkRows: CheckRow[];
  indexRows: IndexRow[];
  enumRows: EnumRow[];
  rowCountRows: RowCountRow[];
  tableCommentRows: TableCommentRow[];
  columnCommentRows: ColumnCommentRow[];
}

function assemble(raw: RawRows): IntrospectedSchema {
  // Build lookup maps keyed by "schema.table"
  const pkSet = buildPkSet(raw.pkRows);
  const fkMap = buildFkMap(raw.fkRows);
  const uniqueMap = buildUniqueMap(raw.uniqueRows);
  const checkMap = buildCheckMap(raw.checkRows);
  const indexMap = buildIndexMap(raw.indexRows);
  const rowCountMap = buildRowCountMap(raw.rowCountRows);
  const tableCommentMap = buildTableCommentMap(raw.tableCommentRows);
  const columnCommentMap = buildColumnCommentMap(raw.columnCommentRows);

  // Group columns by table
  const columnMap = new Map<string, ColumnRow[]>();
  for (const col of raw.columnsRows) {
    const key = `${col.table_schema}.${col.table_name}`;
    if (!columnMap.has(key)) columnMap.set(key, []);
    columnMap.get(key)!.push(col);
  }

  const tables: IntrospectedTable[] = raw.tablesRows.map((t) => {
    const key = `${t.table_schema}.${t.table_name}`;
    const pkCols = pkSet.get(key) ?? new Set<string>();
    const rawCols = columnMap.get(key) ?? [];

    const columns: IntrospectedColumn[] = rawCols.map((c) => ({
      name: c.column_name,
      dataType: c.data_type,
      udtName: c.udt_name,
      isNullable: c.is_nullable === "YES",
      defaultValue: c.column_default,
      ordinalPosition: c.ordinal_position,
      isPrimaryKey: pkCols.has(c.column_name),
      comment: columnCommentMap.get(`${key}.${c.column_name}`) ?? null,
    }));

    return {
      name: t.table_name,
      schema: t.table_schema,
      tableType: t.table_type === "VIEW" ? "view" : "table",
      columns,
      primaryKey: [...pkCols].filter((col) => rawCols.some((c) => c.column_name === col)),
      foreignKeys: fkMap.get(key) ?? [],
      indexes: indexMap.get(key) ?? [],
      uniqueConstraints: uniqueMap.get(key) ?? [],
      checkConstraints: checkMap.get(key) ?? [],
      estimatedRowCount: rowCountMap.get(key) ?? -1,
      comment: tableCommentMap.get(key) ?? null,
    };
  });

  // Assemble enums
  const enumMap = new Map<string, EnumType>();
  for (const row of raw.enumRows) {
    const key = `${row.enum_schema}.${row.enum_name}`;
    if (!enumMap.has(key)) {
      enumMap.set(key, { schema: row.enum_schema, name: row.enum_name, values: [] });
    }
    enumMap.get(key)!.values.push(row.enum_value);
  }

  return {
    tables,
    enums: [...enumMap.values()].sort((a, b) =>
      `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`),
    ),
  };
}

// ---------------------------------------------------------------------------
// Map builders
// ---------------------------------------------------------------------------

function buildPkSet(rows: PkRow[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = `${row.table_schema}.${row.table_name}`;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(row.column_name);
  }
  return map;
}

function buildFkMap(rows: FkRow[]): Map<string, ForeignKey[]> {
  // Group by table key + constraint name
  const intermediate = new Map<string, Map<string, FkRow[]>>();
  for (const row of rows) {
    const tableKey = `${row.table_schema}.${row.table_name}`;
    if (!intermediate.has(tableKey)) intermediate.set(tableKey, new Map());
    const byConstraint = intermediate.get(tableKey)!;
    if (!byConstraint.has(row.constraint_name)) byConstraint.set(row.constraint_name, []);
    byConstraint.get(row.constraint_name)!.push(row);
  }

  const map = new Map<string, ForeignKey[]>();
  for (const [tableKey, byConstraint] of intermediate) {
    const fks: ForeignKey[] = [];
    for (const [constraintName, constraintRows] of byConstraint) {
      const sorted = constraintRows.sort((a, b) => a.key_ordinal - b.key_ordinal);
      fks.push({
        constraintName,
        columns: sorted.map((r) => r.column_name),
        referencedSchema: sorted[0]!.foreign_table_schema,
        referencedTable: sorted[0]!.foreign_table_name,
        referencedColumns: sorted.map((r) => r.foreign_column_name),
      });
    }
    map.set(tableKey, fks);
  }
  return map;
}

function buildUniqueMap(rows: UniqueRow[]): Map<string, UniqueConstraint[]> {
  const intermediate = new Map<string, Map<string, UniqueRow[]>>();
  for (const row of rows) {
    const tableKey = `${row.table_schema}.${row.table_name}`;
    if (!intermediate.has(tableKey)) intermediate.set(tableKey, new Map());
    const byConstraint = intermediate.get(tableKey)!;
    if (!byConstraint.has(row.constraint_name)) byConstraint.set(row.constraint_name, []);
    byConstraint.get(row.constraint_name)!.push(row);
  }

  const map = new Map<string, UniqueConstraint[]>();
  for (const [tableKey, byConstraint] of intermediate) {
    const uniques: UniqueConstraint[] = [];
    for (const [name, constraintRows] of byConstraint) {
      uniques.push({
        name,
        columns: constraintRows
          .sort((a, b) => a.ordinal_position - b.ordinal_position)
          .map((r) => r.column_name),
      });
    }
    map.set(tableKey, uniques);
  }
  return map;
}

function buildCheckMap(rows: CheckRow[]): Map<string, CheckConstraint[]> {
  const map = new Map<string, CheckConstraint[]>();
  for (const row of rows) {
    const key = `${row.table_schema}.${row.table_name}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push({ name: row.constraint_name, expression: row.check_clause });
  }
  return map;
}

function buildIndexMap(rows: IndexRow[]): Map<string, Index[]> {
  const map = new Map<string, Index[]>();
  for (const row of rows) {
    const key = `${row.table_schema}.${row.table_name}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push({
      name: row.index_name,
      columns: row.column_names,
      isUnique: row.is_unique,
      indexType: row.index_type,
    });
  }
  return map;
}

function buildRowCountMap(rows: RowCountRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(`${row.table_schema}.${row.table_name}`, Number(row.row_estimate));
  }
  return map;
}

function buildTableCommentMap(rows: TableCommentRow[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.comment) map.set(`${row.table_schema}.${row.table_name}`, row.comment);
  }
  return map;
}

function buildColumnCommentMap(rows: ColumnCommentRow[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.comment) {
      map.set(`${row.table_schema}.${row.table_name}.${row.column_name}`, row.comment);
    }
  }
  return map;
}
