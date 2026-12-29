# Verified public knowledge corpus

This starter corpus contains short, independently written summaries of selected Income Tax Department and RBI publications, with exact source URLs and access dates. They are not verbatim copies, personalized financial advice, or an exhaustive tax reference. The financial year of each time-sensitive publication is explicit. New material should be reviewed by a human before ingestion.

Add Markdown or UTF-8 text documents using this front matter:
```yaml
---
title: "Exact publication title (source summary)"
sourceUrl: "https://www.incometax.gov.in/iec/foportal/..."
financialYear: "2025-26"
retrievedOn: "2026-12-28"
topic: "tax"
---
```
Use `topic: literacy` for public financial education and `General` only for procedural/non-year-specific content. Never label a date-sensitive rule General. Ingestion rejects absent or invalid metadata and non-allowlisted official hosts. Source texts are reviewed locally; an official URL by itself does not authenticate uploaded text. Only maintainers can ingest public sources, never arbitrary clients.
Run `npm run ingest:knowledge` from backend after migration and setting a supported embedding model. No personal bank statements or secrets belong in this public directory.
