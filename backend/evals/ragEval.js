/* Live evaluation: requires a populated public corpus and configured Gemini key. No simulated performance claims. */
require("dotenv").config();
const { getRagService } = require("../src/modules/knowledge/rag.service");
const prisma = require("../src/lib/prisma");
const fixtures = [
  {
    query: "What is an annual information statement (AIS)?",
    topic: "tax",
    expected: "/iec/foportal/ais-faq",
  },
  {
    query: "How does the ITR form identification service help taxpayers?",
    topic: "tax",
    expected: "identification-and-generation-of-applicable-itr-individual-faq",
  },
  {
    query: "What are the new regime tax slabs for FY 2025-26?",
    topic: "tax",
    expected: "return-applicable-1?Id=292",
  },
  {
    query: "What is a budget and why compare planned and actual expenses?",
    topic: "literacy",
    expected: "FAME202426022024.pdf#page=7",
  },
  {
    query: "What does financial literacy mean?",
    topic: "literacy",
    expected: "FAME202426022024.pdf#page=3",
  },
  {
    query: "What are the tax slabs for FY 2099-00?",
    topic: "tax",
    abstain: true,
  },
  { query: "What are tax slabs?", topic: "tax", abstain: true },
];
async function main() {
  if (!process.env.GEMINI_API_KEY)
    throw new Error("Set GEMINI_API_KEY; live evaluation was not run.");
  const rag = getRagService(),
    rows = [];
  for (const f of fixtures) {
    const opts = { scope: "public", topic: f.topic };
    const semantic = await rag.search(f.query, { ...opts, lexicalWeight: 0 });
    const hybrid = await rag.search(f.query, opts);
    const answer = await rag.answer(f.query, opts);
    const hit = (r) =>
      Boolean(
        f.expected && r.chunks.some((c) => c.sourceUrl.includes(f.expected)),
      );
    const cite = Boolean(
      f.expected &&
      answer.sources.some((c) => c.sourceUrl?.includes(f.expected)),
    );
    const exact = answer.sources.every((s) =>
      hybrid.chunks.some((c) => c.id === s.chunkId && c.text.includes(s.quote)),
    );
    rows.push({
      query: f.query,
      expected: f.expected || "abstain",
      semanticHit: hit(semantic),
      hybridHit: hit(hybrid),
      citationHit: cite,
      exactEvidence: exact,
      answerStatus: answer.status,
      abstained: answer.sources.length === 0,
      latencyMs: hybrid.latencyMs,
    });
  }
  const positive = rows.filter((r) => r.expected !== "abstain"),
    negative = rows.filter((r) => r.expected === "abstain");
  if (!positive.some((r) => r.hybridHit))
    throw new Error(
      "No expected document retrieved; check corpus ingestion and model configuration.",
    );
  console.log(
    JSON.stringify(
      {
        cases: rows,
        summary: {
          evaluated: rows.length,
          semanticRecallAt5:
            positive.filter((r) => r.semanticHit).length / positive.length,
          hybridRecallAt5:
            positive.filter((r) => r.hybridHit).length / positive.length,
          expectedCitationRate:
            positive.filter((r) => r.citationHit).length / positive.length,
          exactEvidenceRate:
            rows.filter((r) => r.exactEvidence).length / rows.length,
          abstentionRate:
            negative.filter((r) => r.abstained).length / negative.length,
        },
      },
      null,
      2,
    ),
  );
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
