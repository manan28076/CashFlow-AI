const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../src/modules/knowledge/rag.core");
const {
  createRagService,
  getYear,
} = require("../src/modules/knowledge/rag.service");
const {
  extractDocument,
} = require("../src/modules/knowledge/document.extract");
const cfg = {
  model: "test-model",
  dimensions: 3,
  modelKey: "test-model:3",
  threshold: 0.5,
  candidateLimit: 20,
  usePgvector: false,
};
const meta = {
  title: "Test summary",
  sourceUrl: "https://www.incometax.gov.in/iec/foportal/ais-faq",
  financialYear: "2025-26",
  retrievedOn: "2026-01-01",
  topic: "tax",
};
const text =
  "A simulated receipt identifies a monthly rent expense of INR 5000. It is a test fixture.";
const row = (kind = "PUBLIC", ownerId = null) => ({
  id: "c1",
  docId: "d1",
  chunkIndex: 0,
  text,
  embedding: [1, 0, 0],
  doc: {
    id: "d1",
    kind,
    ownerId,
    scopeKey: kind === "PUBLIC" ? "public" : "user:" + ownerId,
    status: "READY",
    embeddingModel: cfg.modelKey,
    topic: "tax",
    financialYear: "2025-26",
    title: "Example summary",
    sourceUrl: kind === "PUBLIC" ? meta.sourceUrl : "",
    retrievedOn: new Date("2026-01-01"),
  },
});
const make = ({
  rows = [row()],
  select = async ({ chunks }) => [
    { chunkId: chunks[0].id, quote: chunks[0].text },
  ],
  embed = async () => [1, 0, 0],
  available = true,
} = {}) => {
  let filter,
    calls = 0;
  const db = {
    knowledgeDoc: {
      findFirst: async ({ where }) => (
        (filter = where),
        available ? { id: "d1" } : null
      ),
    },
    knowledgeChunk: {
      findMany: async () => {
        calls++;
        return rows;
      },
    },
  };
  return {
    rag: createRagService({ db, embed, select, cfg }),
    getFilter: () => filter,
    getCalls: () => calls,
  };
};

test("strict official metadata and URL validation", () => {
  assert.equal(core.validateMetadata(meta).financialYear, "2025-26");
  for (const sourceUrl of [
    "http://incometax.gov.in/abc",
    "https://incometax.gov.in.evil.test/a",
    "https://www.incometax.gov.in/",
    "https://u:pw@incometax.gov.in/a",
    "https://rbi.org.in/a",
  ])
    assert.throws(() => core.validateMetadata({ ...meta, sourceUrl }));
  for (const financialYear of ["2025", "2025-28", "latest"])
    assert.throws(() => core.validateMetadata({ ...meta, financialYear }));
  assert.throws(() =>
    core.validateMetadata({ ...meta, retrievedOn: "2026-02-30" }),
  );
  assert.throws(() => core.parseFrontMatter("Untrusted text"), /metadata/);
});
test("chunking bounds, no empty chunks, and long paragraph handling", () => {
  const raw = "A long paragraph about evidence based retrieval. ".repeat(100);
  const chunks = core.chunkText(raw, { maxChunkChars: 250, overlapChars: 40 });
  assert.ok(chunks.length > 5);
  for (const c of chunks) {
    assert.ok(c.text.length <= 250 && c.text.length > 0);
    assert.ok(raw.includes(c.text));
  }
  assert.throws(() => core.normalizedText("x".repeat(core.MAX_CHARS + 1)));
  assert.throws(() =>
    core.chunkText(raw, { maxChunkChars: 80, overlapChars: 40 }),
  );
});
test("strict vector dimensions and invalid numbers", () => {
  assert.equal(core.cosineSimilarity([1, 0], [1, 0, 0]), null);
  assert.equal(core.cosineSimilarity([NaN, 0], [1, 0]), null);
  assert.equal(core.cosineSimilarity([0, 0], [1, 0]), null);
  assert.equal(core.cosineSimilarity([1, 0], [1, 0]), 1);
});
test("hybrid BM25 reranks exact keyword matches while relevance gate rejects unrelated vectors", () => {
  const rows = [
    {
      id: "a",
      text: "Ordinary budgeting and income",
      embedding: [0.9, 0.2, 0],
    },
    { id: "b", text: "Rent receipt rent 5000", embedding: [0.8, 0.5, 0] },
    { id: "c", text: "Rent receipt rent 5000", embedding: [0, 1, 0] },
  ];
  const ranked = core.rankChunks("rent receipt", [1, 0, 0], rows);
  assert.equal(ranked[0].id, "b");
  assert.ok(!ranked.some((r) => r.id === "c"));
  assert.equal(
    core.rankChunks("rent receipt", [1, 0, 0], rows, { lexicalWeight: 0 })[0]
      .id,
    "a",
  );
});
test("financial year extraction correctly distinguishes AY and FY", () => {
  assert.equal(getYear("FY 2025-26"), "2025-26");
  assert.equal(getYear("AY 2026-27"), "2025-26");
  assert.equal(getYear("AY 2026-29"), undefined);
});
test("empty corpus abstains without embedding API call", async () => {
  const { rag } = make({
    available: false,
    embed: async () => {
      throw new Error("unexpected call");
    },
  });
  assert.equal((await rag.answer("AIS", { topic: "tax" })).status, "empty");
});
test("missing year and conflicting year fail closed", async () => {
  const { rag, getCalls } = make();
  assert.equal(
    (await rag.answer("Tax slabs", { topic: "tax" })).status,
    "needs_year",
  );
  assert.equal(
    (
      await rag.answer("Tax slabs FY 2025-26", {
        topic: "tax",
        financialYear: "2024-25",
      })
    ).status,
    "needs_year",
  );
  assert.equal(
    (
      await rag.answer("Compare tax rates FY 2025-26 and FY 2026-27", {
        topic: "tax",
      })
    ).status,
    "needs_year",
  );
  assert.equal(getCalls(), 0);
});
test("scope filter is owner-bound and defense-in-depth drops foreign rows", async () => {
  const { rag, getFilter } = make({
    rows: [
      row("PRIVATE", "other-user"),
      { ...row("PRIVATE", "alice"), id: "c2" },
    ],
  });
  const result = await rag.answer("simulate receipt", {
    scope: "private",
    userId: "alice",
  });
  assert.equal(getFilter().ownerId, "alice");
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].chunkId, "c2");
  assert.equal(result.sources[0].sourceUrl, null);
  assert.throws(() => core.scopeFilter({ scope: "private", model: "test" }));
});
test("wrong model and year excluded even when candidate adapter returns stale rows", async () => {
  const stale = row();
  stale.doc.embeddingModel = "other:3";
  const { rag } = make({ rows: [stale] });
  assert.equal(
    (
      await rag.answer("Tax rates FY 2025-26", {
        scope: "public",
        topic: "tax",
      })
    ).status,
    "no_relevant_source",
  );
});
test("excerpts with validated backend source metadata only", async () => {
  const { rag } = make();
  const result = await rag.answer("financial record", {
    scope: "public",
    topic: "tax",
  });
  assert.equal(result.status, "grounded");
  assert.equal(result.sources[0].quote, text);
  assert.equal(result.sources[0].sourceUrl, meta.sourceUrl);
  assert.ok(result.answer.includes("[1]"));
  assert.equal(result.chunks.length, 0);
});
test("invented quote, nonexistent citation, oversized quote and empty selection all abstain", async () => {
  for (const selections of [
    [{ chunkId: "c1", quote: "Fake number: rent is INR 7000." }],
    [{ chunkId: "invented", quote: text }],
    [{ chunkId: "c1", quote: "x".repeat(701) }],
    [],
  ]) {
    const { rag } = make({ select: async () => selections });
    const result = await rag.answer("rent", { scope: "public" });
    assert.equal(result.status, "insufficient_evidence");
    assert.equal(result.sources.length, 0);
    assert.ok(!result.answer.includes("7000"));
  }
});
test("provider error or incompatible embedding fails closed", async () => {
  for (const embed of [
    async () => {
      throw Error("provider offline");
    },
    async () => [1, 2],
  ]) {
    const { rag } = make({ embed });
    assert.equal(
      (await rag.answer("rent", { scope: "public" })).status,
      "error",
    );
  }
});
test("document extraction enforces formats and UTF-8", async () => {
  assert.equal(
    (
      await extractDocument({
        originalname: "receipt.txt",
        buffer: Buffer.from(text),
      })
    ).body,
    text,
  );
  await assert.rejects(() =>
    extractDocument({ originalname: "receipt.exe", buffer: Buffer.from(text) }),
  );
  await assert.rejects(() =>
    extractDocument({
      originalname: "receipt.txt",
      buffer: Buffer.from([255, 254, 253]),
    }),
  );
  await assert.rejects(() =>
    extractDocument({
      originalname: "receipt.txt",
      buffer: Buffer.from("x\0y"),
    }),
  );
});
test("SQL guard prevents access to private corpus through alternate relation syntax", () => {
  const { assertSafeSelect } = require("../src/modules/ai/utils/sqlGuard");
  for (const sql of [
    'SELECT * FROM "KnowledgeDoc"',
    'SELECT * FROM "Transaction" t, "KnowledgeDoc" d',
    'SELECT * FROM public."Transaction"',
    'SELECT * FROM "Account" a, "KnowledgeChunk" c',
    'SELECT * FROM "Transaction" WHERE id IN (SELECT id FROM "KnowledgeDoc")',
  ]) {
    assert.throws(() => assertSafeSelect(sql));
  }
  assert.ok(
    assertSafeSelect(
      'WITH t AS (SELECT id FROM "Transaction") SELECT * FROM t',
    ),
  );
});
