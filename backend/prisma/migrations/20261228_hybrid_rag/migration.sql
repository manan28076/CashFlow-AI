-- Preserve existing documents but require re-ingestion with validated metadata and a known embedding model.
ALTER TABLE "KnowledgeDoc" ADD COLUMN "scopeKey" TEXT NOT NULL DEFAULT 'public',
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN "topic" TEXT NOT NULL DEFAULT 'tax',
  ADD COLUMN "ownerId" TEXT,
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'NEEDS_REINDEX',
  ADD COLUMN "embeddingModel" TEXT,
  ADD COLUMN "rawText" TEXT,
  ADD COLUMN "errorCode" TEXT;
DROP INDEX "KnowledgeDoc_contentHash_key";
CREATE UNIQUE INDEX "KnowledgeDoc_scopeKey_contentHash_key" ON "KnowledgeDoc"("scopeKey","contentHash");
CREATE INDEX "KnowledgeDoc_scopeKey_status_topic_financialYear_idx" ON "KnowledgeDoc"("scopeKey","status","topic","financialYear");
CREATE INDEX "KnowledgeDoc_ownerId_status_idx" ON "KnowledgeDoc"("ownerId","status");
ALTER TABLE "KnowledgeDoc" ADD CONSTRAINT "KnowledgeDoc_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KnowledgeDoc" ADD CONSTRAINT "KnowledgeDoc_scope_check" CHECK (
  ("kind" = 'PUBLIC' AND "scopeKey" = 'public' AND "ownerId" IS NULL)
  OR ("kind" = 'PRIVATE' AND "scopeKey" = 'user:' || "ownerId" AND "ownerId" IS NOT NULL)
);
CREATE INDEX "KnowledgeChunk_fts_idx" ON "KnowledgeChunk" USING GIN (to_tsvector('simple', "text"));
