# Evaluation results

Run the evaluation scripts against a test environment. Results below are small, dated checks, not general performance guarantees.

## October 14, 2026: anomaly evaluation

The repository retains the original output in [latest-summary.json](../backend/evals/results/latest-summary.json) (commit recorded as `b32f75a`). Five deterministic anomaly cases passed; the results file reports an average latency of 4.8 ms. The model recorded in that JSON is `gemini-2.5-flash`, but the anomaly suite itself does not require an LLM. The SQL, categorization and agent trajectory suites were not completed in that run.

## December 29, 2026: live RAG smoke test

Run by the project maintainer using Gemini and the Supabase corpus of six source summaries (seven chunks).

| Metric | Result |
| --- | --- |
| Semantic Recall@5 | 5/5 |
| Hybrid Recall@5 | 5/5 |
| Expected citation match | 5/5 |
| Evidence validation | 5/5 answerable cases |
| Abstention | 2/2 |

Four answerable retrieval timings visible in the terminal output were 909, 918, 927 and 1,298 ms; these are retrieval timings, not end-to-end answer latency. Both retrieval methods scored equally on this small corpus, so it does not demonstrate an improvement from hybrid search.

The private document upload and retrieval flow was subsequently smoke-tested in the deployed application. Optional managed pgvector activation and broader accuracy/latency benchmarks remain unmeasured.

## Reproduce

From `backend`:

```sh
npm run eval -- --suite anomaly
npm run eval:rag
```

Use `DATABASE_URL_EVAL` pointing to an isolated database for database-backed evaluation suites. The RAG evaluator requires a configured Gemini API key and ingested documents. Keep the datasets, scoring code and original benchmark output so results remain auditable.
