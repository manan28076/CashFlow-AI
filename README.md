# CashFlow AI

A personal finance application for tracking transactions, managing budgets and asking questions about financial records and sourced knowledge.

[Live demo](https://cash-flow-ai-rose.vercel.app) · [API health](https://cashflow-ai-oz1i.onrender.com) · [RAG setup](docs/hybrid-rag.md) · [Evaluation results](docs/EVAL_RESULTS.md)

The stack is React, TypeScript and Vite on the frontend; Express, PostgreSQL, Prisma, Gemini, Redis and BullMQ on the backend. The demo is deployed on Vercel and Render. The backend may take a moment to wake up after inactivity.

## Features

- Transaction and account management, bank-statement imports, duplicate detection and budget tracking.
- Merchant categorization with user corrections, statistical anomaly detection, financial summaries and AI-assisted queries.
- Read-only, user-scoped text-to-SQL; write actions require explicit confirmation.
- Hybrid retrieval over reviewed public source summaries and user-uploaded text documents, with citations and abstention when evidence is insufficient.
- Redis/BullMQ asynchronous document indexing, AI request metrics and subscription management.

## Architecture

```mermaid
flowchart LR
    UI["React / Vite"] --> API["Express API"]
    API --> PG[("PostgreSQL / Prisma")]
    API --> Agent["Finance agent"]
    Agent --> SQL["Read-only SQL"]
    SQL --> PG
    Agent --> RAG["Semantic + BM25 retrieval"]
    RAG --> PG
    RAG --> Gemini["Gemini embeddings and evidence selection"]
    API --> Queue["Redis / BullMQ"]
    Queue --> Worker["Indexing worker"]
    Worker --> Gemini
    Worker --> PG
```

The public knowledge corpus starts with six curated source summaries. Document chunks and vectors are stored in PostgreSQL; the worker receives only document IDs. The optional pgvector path is documented in [docs/hybrid-rag.md](docs/hybrid-rag.md).

## Local development

Use Node.js 22.12+ or 24+, npm, and a disposable PostgreSQL database. Configure a Gemini API key to use AI features.

```sh
git clone https://github.com/manan28076/CashFlow-AI.git
cd CashFlow-AI/backend
npm ci
```

Copy `backend/.env.example` to `backend/.env` and supply local/test database URLs, a JWT secret, and the relevant provider credentials. Keep credentials out of Git.

For a fresh, empty **development database only**, sync the current Prisma schema:

```sh
npx prisma generate
npx prisma db push
npm run seed
npm run ingest:knowledge
npm run dev
```

The historical migrations do not yet cover every field in the current Prisma schema; the development schema sync is not a production migration procedure and does not install SQL-only constraints or indexes. For an existing database, review migration history and take a backup before applying migrations. Never reset or force-push a live database.

In another terminal:

```sh
cd CashFlow-AI/frontend
npm ci
npm run dev
```

Copy `frontend/.env.example` to `frontend/.env.local` if you need custom API URLs or Google sign-in. Open the URL printed by Vite (normally `http://localhost:5173`).

### Private document indexing

Set `RAG_REDIS_URL` in the backend environment. Either start a dedicated worker with `npm run worker:knowledge`, or set `RAG_WORKER_IN_PROCESS=true` and start the web service. The latter is intended for small deployments; it pauses when the web service sleeps. See [RAG setup](docs/hybrid-rag.md) for ingestion and indexing limits.

## Tests

From `backend`:

```sh
npm test
npm run eval:rag
```

The tests that write to a database must use a disposable test database; some RAG integration tests additionally require `RAG_INTEGRATION_TEST=1`. RAG evaluation requires a populated corpus and valid Gemini key. The separate `npm run eval` uses the datasets in `backend/evals`; configure an isolated `DATABASE_URL_EVAL` for database-backed evaluations.

From `frontend`:

```sh
npm run lint
npm run typecheck
npm run build
```

The December 29 live RAG smoke test retrieved and cited the expected source for all five answerable questions and abstained on both unsupported/underspecified questions. This is a small evaluation set, not an estimate of general accuracy. See [evaluation results](docs/EVAL_RESULTS.md).

## Repository layout

- `frontend/src/`: pages, UI components, hooks and API clients.
- `backend/src/modules/`: API routes, service logic, AI agents and document retrieval.
- `backend/prisma/`: database schema and migrations.
- `backend/knowledge/`: reviewed source summaries.
- `backend/tests/`, `backend/evals/`: regression tests and evaluation datasets.

## Limitations

Public sources are manually curated rather than automatically updated. Retrieval and citation validation reduce unsupported responses but do not guarantee correctness or completeness. Uploaded text is processed by the configured AI provider with user consent; remove sensitive information before uploading. Free-tier Redis does not guarantee persistence across restarts.
