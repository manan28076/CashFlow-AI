# Hybrid financial knowledge retrieval

CashFlow's existing Finance Agent now supports public knowledge, private document and hybrid record/knowledge workflows. The public starter corpus is six sourced summaries (three Income Tax Department, three RBI), not a comprehensive financial/tax database. Read source documents before adding new material. No credentials or real financial records are committed.

## Flow

1. A maintainer ingests reviewed public source summaries (or a signed-in user consents to upload a private document).
2. Strict metadata validation, normalized text hashing and bounded overlapping chunking.
3. Gemini retrieval-document embeddings; all vectors use the configured model and dimension. Public-only embedding cache is optional Redis. Query and private embeddings are not placed in Redis.
4. PostgreSQL stores chunks and metadata; public/publication and owner-specific scopes are enforced for every query. Legacy unverified vectors remain excluded until re-ingested.
5. Search uses semantic cosine similarity, BM25 lexical reranking, metadata/year filters and relevance gating. Default exact-search mode deliberately refuses a corpus over 2,000 eligible chunks rather than silently sampling it. Optional pgvector mode selects a bounded semantic and lexical candidate set in PostgreSQL with HNSW and full-text indexing available.
6. A separate, **no-tools** Gemini call selects exact contiguous excerpts. The backend verifies every chunk ID and quote against the retrieved text. Only verified excerpts plus stored citations are shown (no unverified generated paraphrases).
7. Hybrid mode also shows real database tool results, not unconstrained model assertions. Document text is not exposed to a tool-enabled model. The legacy SQL paths use the parsed, allowlisted, read-only SQL guard.

This is deliberately extractive grounding, not a guarantee that every chosen excerpt is complete or relevant. Citation provenance is not legal verification, and similarities are not calibrated confidence probabilities. The generation model can still select unhelpful evidence; the live evaluation runner measures this.

## Local setup / migration

From `backend`:

```sh
npm ci
npx prisma generate
npm run ingest:knowledge
npm start
```

Prepare the disposable development database as described in the [README](../README.md#local-development), or apply reviewed migrations to an existing database. Use the existing PostgreSQL connection variables (`DATABASE_URL`, `DIRECT_URL`), JWT and `GEMINI_API_KEY`. Apply migration to a backup/staging database first. If the existing database is managed via Prisma db push rather than migrations, reconcile migration history before deploy; do not reset production. Migration marks legacy public documents NEEDS_REINDEX, keeping their data but excluding them from retrieval until reingested. Public source summaries are not inserted automatically; run ingestion with valid API credentials.

Optional backend environment variables:

| Variable | Default / purpose |
|---|---|
| RAG_EMBEDDING_MODEL | gemini-embedding-001 (verify availability on your account) |
| RAG_EMBEDDING_DIMENSIONS | 768; changing model or dimensions requires re-ingestion |
| RAG_SIMILARITY_THRESHOLD | 0.50, calibrate using live evaluation |
| RAG_PGVECTOR_ENABLED | false; enable only after extension setup |
| RAG_REDIS_URL | Redis connection; falls back to REDIS_URL; required for queued private indexing |
| RAG_WORKER_IN_PROCESS | false; set true to run the indexing worker alongside the HTTP backend |
| RAG_INLINE_INDEXING | false; set true **only** for local development without Redis |

### PostgreSQL vector search

For hosts supporting pgvector, run `scripts/enablePgvector.sql` as a DB role permitted to create the extension and index. Keep 768 embedding dimensions and set `RAG_PGVECTOR_ENABLED=true`. The migration itself does not require pgvector. Depending on corpus size and filters PostgreSQL may choose an exact plan; measure with EXPLAIN in staging. If the extension is unavailable, keep bounded exact search. The optional extension path has not been verified against a live managed pgvector instance.

### Worker and PDF documents

Set RAG_REDIS_URL (or REDIS_URL). For a small demo using one web service, set RAG_WORKER_IN_PROCESS=true and restart the backend. No additional worker service is required. The worker shares CPU/memory with the web service and stops when the service sleeps or restarts. Use a dedicated worker for continuous processing; leave the flag false and run as a separate process on the same DB:
```sh
npm run worker:knowledge
```
Use a Redis-compatible instance with the noeviction policy; a non-persistent cache may lose pending jobs on restart (affected pending documents may need deletion/re-upload). Worker jobs carry only DB document IDs; text is never stored in the Redis queue. Keep the worker active. On failure the document status is retryable. In local inline mode the upload waits for indexing. For PDF text extraction install Poppler's `pdftotext` executable on the backend host (not an LLM OCR parser). Text PDFs up to 50 pages, TXT, MD and CSV up to 2 MB/100,000 extracted characters are supported; scanned PDFs without text and encrypted PDFs are rejected. Private uploads are capped at 10 per authenticated owner, deduplicated by content and deleted with indexed chunks. If the embedding model changes, re-upload older private documents to reindex them.

The UI asks for consent because document excerpts/text are sent to the configured AI provider for embedding and evidence selection. Do not upload unredacted sensitive documents. DB/provider encryption, retention and access policy must be configured for production. The app eliminates routine raw query logging, but database backups/provider handling are governed separately.

### API and UI

Existing `POST /api/ai/agent` accepts optional `mode`: auto, knowledge, documents, hybrid. Tax questions involving rates/limits require an explicit FY or AY. Knowledge results carry `groundingStatus`, `sources` and (hybrid) `verifiedData`. Public source links, exact excerpts, date/year and source context are displayed in the chat. No-answer and provider failures fail closed, with no ungrounded frontend fallback.

Authenticated endpoints:
- GET /api/knowledge/documents
- POST /api/knowledge/documents (multipart `document`, `consent=true`)
- POST /api/knowledge/documents/:id/retry
- DELETE /api/knowledge/documents/:id

## Verification

```sh
npm test
# only in a disposable PostgreSQL database, with DATABASE_URL + DIRECT_URL + JWT_SECRET
RAG_INTEGRATION_TEST=1 npm test
# after live public ingestion and configuring the official API key
npm run eval:rag
```

The evaluation runner compares semantic-only and hybrid retrieval expected-source Recall@5, citation match, exact-evidence rate and abstention cases. These are a small starter set, not statistical accuracy claims; expand the reviewed dataset and measure p95 latency/cost in staging. The small December 29 live smoke test is summarized in [evaluation results](EVAL_RESULTS.md).

Frontend: `npm run typecheck` and `npm run build` from frontend.

Before deployment, verify migration compatibility, worker connectivity and source ingestion in a test environment.
