/**
 * Introspector
 *
 * Crawls `information_schema` + the foreign-key graph of a Postgres database
 * into a structured schema object that downstream stages (retriever, planner)
 * can reason about.
 *
 * Not yet implemented — Phase 1.
 */

export interface IntrospectedColumn {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
}

export interface IntrospectedTable {
  name: string;
  schema: string;
  columns: IntrospectedColumn[];
}

export interface IntrospectedSchema {
  tables: IntrospectedTable[];
}

export function introspect(): Promise<IntrospectedSchema> {
  return Promise.reject(new Error("Not implemented: introspector.introspect()"));
}
