-- Optional: run only on a PostgreSQL host that provides pgvector. Default dimensions: 768.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE INDEX IF NOT EXISTS "KnowledgeChunk_embedding_hnsw_768"
  ON "KnowledgeChunk" USING hnsw ((embedding::vector(768)) vector_cosine_ops)
  WHERE array_length(embedding,1)=768;
