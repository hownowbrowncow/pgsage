/**
 * Retriever
 *
 * Embeds table/column/variable descriptions and performs semantic search
 * (pgvector-backed) to surface the schema subset relevant to a given
 * natural-language question.
 *
 * Not yet implemented — Phase 1.
 */

export interface RetrievedSchemaChunk {
  objectType: "table" | "column" | "variable";
  objectRef: string;
  content: string;
  score: number;
}

export function retrieve(_question: string): Promise<RetrievedSchemaChunk[]> {
  return Promise.reject(new Error("Not implemented: retriever.retrieve()"));
}
