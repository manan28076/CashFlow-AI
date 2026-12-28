// Run only with an isolated disposable PostgreSQL test database.
const { test } = require("node:test");
const assert = require("node:assert/strict");
test(
  "RAG PostgreSQL atomic ingestion, deduplication, scope isolation and deletion",
  { skip: process.env.RAG_INTEGRATION_TEST !== "1" },
  async () => {
    const prisma = require("../src/lib/prisma");
    const {
      createRagService,
    } = require("../src/modules/knowledge/rag.service");
    const { contentHash } = require("../src/modules/knowledge/rag.core");
    const u1 = await prisma.user.create({
      data: { email: "rag-a-" + Date.now() + "@example.test" },
    });
    const u2 = await prisma.user.create({
      data: { email: "rag-b-" + Date.now() + "@example.test" },
    });
    const modelKey = "mock-rag-integration:3";
    const rag = createRagService({
      db: prisma,
      cfg: {
        model: "mock-rag-integration",
        dimensions: 3,
        modelKey,
        threshold: 0.5,
        candidateLimit: 100,
        usePgvector: false,
      },
      embed: async () => [1, 0, 0],
      select: async ({ chunks }) => [
        { chunkId: chunks[0].id, quote: chunks[0].text },
      ],
    });
    const docText =
      "Synthetic test document. The mock record contains only test data for retrieval.";
    const pub = `---\ntitle: "Integration test publication"\nsourceUrl: "https://www.incometax.gov.in/iec/foportal/test-fixture"\nfinancialYear: "2025-26"\nretrievedOn: "2026-01-01"\ntopic: "tax"\n---\n${docText}`;
    try {
      assert.equal((await rag.ingestPublic(pub)).skipped, false);
      assert.equal((await rag.ingestPublic(pub)).skipped, true);
      assert.equal(
        await prisma.knowledgeDoc.count({
          where: { embeddingModel: modelKey, kind: "PUBLIC" },
        }),
        1,
      );
      assert.equal(
        (
          await rag.answer("Test document FY 2025-26", {
            scope: "public",
            topic: "tax",
          })
        ).status,
        "grounded",
      );
      assert.equal(
        (
          await rag.answer("Test document FY 2024-25", {
            scope: "public",
            topic: "tax",
          })
        ).status,
        "empty",
      );
      const create = (ownerId) =>
        prisma.knowledgeDoc.create({
          data: {
            ownerId,
            kind: "PRIVATE",
            scopeKey: "user:" + ownerId,
            title: "Private test",
            sourceUrl: "",
            topic: "private",
            financialYear: "General",
            retrievedOn: new Date(),
            status: "PENDING",
            rawText: docText,
            contentHash: contentHash(docText),
          },
        });
      const a = await create(u1.id),
        b = await create(u2.id);
      await rag.indexPrivate(a.id);
      await rag.indexPrivate(b.id);
      const res = await rag.answer("test document", {
        scope: "private",
        userId: u1.id,
      });
      assert.equal(res.status, "grounded");
      assert.equal(res.sources[0].documentId, a.id);
      assert.ok(!res.sources.some((s) => s.documentId === b.id));
      const ready = await prisma.knowledgeDoc.findUnique({
        where: { id: a.id },
      });
      assert.equal(ready.rawText, null);
      assert.equal(ready.status, "READY");
      await prisma.knowledgeDoc.delete({ where: { id: a.id } });
      assert.equal(
        await prisma.knowledgeChunk.count({ where: { docId: a.id } }),
        0,
      );
      assert.equal(
        (await rag.answer("test document", { scope: "private", userId: u1.id }))
          .status,
        "empty",
      );
      assert.equal(
        (await rag.answer("test document", { scope: "private", userId: u2.id }))
          .status,
        "grounded",
      );
    } finally {
      await prisma.knowledgeDoc.deleteMany({
        where: { embeddingModel: modelKey, kind: "PUBLIC" },
      });
      await prisma.user.deleteMany({ where: { id: { in: [u1.id, u2.id] } } });
      await prisma.$disconnect();
    }
  },
);

test(
  "authenticated knowledge routes: consent, duplicate upload, isolation, citations and hybrid data",
  { skip: process.env.RAG_INTEGRATION_TEST !== "1" },
  async () => {
    const prisma = require("../src/lib/prisma");
    process.env.RAG_INLINE_INDEXING = "true";
    process.env.RAG_EMBEDDING_DIMENSIONS = "3";
    process.env.RAG_EMBEDDING_MODEL = "mock-route-rag";
    delete process.env.RAG_REDIS_URL;
    delete process.env.REDIS_URL;
    const jwt = require("jsonwebtoken");
    const { once } = require("node:events");
    const gemini = require("../src/modules/ai/services/gemini.service");
    const originalEmbed = gemini.embedText,
      originalCall = gemini.callGemini;
    let agentTurns = 0;
    gemini.embedText = async () => [1, 0, 0];
    gemini.callGemini = async (args) => {
      if (args.agentName === "rag_evidence_selection") {
        const payload = JSON.parse(args.contents[0].parts[0].text);
        return {
          data: {
            selections: [
              { chunkId: payload.chunks[0].id, quote: payload.chunks[0].text },
            ],
          },
        };
      }
      if (args.agentName === "finance_agent") {
        if (agentTurns++ === 0)
          return {
            raw: {
              functionCalls: [
                { name: "get_spending_summary", args: { groupBy: "category" } },
              ],
            },
          };
        return {
          raw: { functionCalls: [], text: "INVENTED FIGURE 999999999" },
        };
      }
      throw new Error("Unexpected mock call");
    };
    const app = require("../app");
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const root = "http://127.0.0.1:" + server.address().port + "/api";
    const u1 = await prisma.user.create({
      data: { email: "rag-api-a-" + Date.now() + "@example.test" },
    });
    const u2 = await prisma.user.create({
      data: { email: "rag-api-b-" + Date.now() + "@example.test" },
    });
    const token = (u) => jwt.sign({ id: u.id }, process.env.JWT_SECRET);
    const request = (url, u, opts = {}) =>
      fetch(root + url, {
        ...opts,
        headers: {
          ...opts.headers,
          ...(u ? { Authorization: "Bearer " + token(u) } : {}),
        },
      });
    const body =
      "Synthetic route test document indicating a sample expense, not actual user data.";
    const upload = (u, consent) => {
      const f = new FormData();
      f.append("document", new Blob([body]), "example.txt");
      if (consent) f.append("consent", "true");
      return request("/knowledge/documents", u, { method: "POST", body: f });
    };
    const ask = (u, message, mode) =>
      request("/ai/agent", u, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, mode }),
      });
    try {
      assert.equal((await request("/knowledge/documents", null)).status, 401);
      assert.equal((await upload(u1, false)).status, 400);
      // Two concurrent identical uploads: 1 record, second response returns the same ID.
      const [a, b] = await Promise.all([upload(u1, true), upload(u1, true)]);
      assert.deepEqual([a.status, b.status].sort(), [200, 202]);
      const [aa, bb] = await Promise.all([a.json(), b.json()]);
      assert.equal(aa.data.id, bb.data.id);
      const id = aa.data.id;
      const own = await request("/knowledge/documents", u1);
      assert.equal((await own.json()).data[0].status, "READY");
      assert.equal(
        (await (await request("/knowledge/documents", u2)).json()).data.length,
        0,
      );
      assert.equal(
        (
          await request("/knowledge/documents/" + id + "/retry", u2, {
            method: "POST",
          })
        ).status,
        404,
      );
      assert.equal(
        (await request("/knowledge/documents/" + id, u2, { method: "DELETE" }))
          .status,
        404,
      );
      const privateAnswer = await (
        await ask(u1, "What does my document say?", "documents")
      ).json();
      assert.equal(privateAnswer.data.groundingStatus, "grounded");
      assert.equal(privateAnswer.data.sources[0].documentId, id);
      assert.equal(privateAnswer.data.sources[0].quote, body);
      const foreign = await (
        await ask(u2, "Find the document " + id, "documents")
      ).json();
      assert.equal(foreign.data.groundingStatus, "empty");
      assert.equal(foreign.data.sources.length, 0);
      const hybrid = await (
        await ask(u1, "Compare my document with my spending", "hybrid")
      ).json();
      assert.equal(hybrid.data.groundingStatus, "grounded");
      assert.equal(hybrid.data.verifiedData[0].data.totalSpending, 0);
      assert.ok(!hybrid.data.answer.includes("999999999"));
      assert.equal(
        (await request("/knowledge/documents/" + id, u1, { method: "DELETE" }))
          .status,
        200,
      );
      assert.equal(
        await prisma.knowledgeChunk.count({ where: { docId: id } }),
        0,
      );
    } finally {
      gemini.embedText = originalEmbed;
      gemini.callGemini = originalCall;
      await new Promise((resolve) => server.close(resolve));
      await prisma.user.deleteMany({ where: { id: { in: [u1.id, u2.id] } } });
      await prisma.$disconnect();
    }
  },
);
