-- Enable pgvector for schema-embedding similarity search.
CREATE EXTENSION IF NOT EXISTS vector;

-- Handy for schema_embeddings' default uuid primary key.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
