const crypto = require("node:crypto");
const MAX_CHARS = 100000;
const MAX_CHUNKS = 160;
const PUBLIC_HOSTS = [
  "incometax.gov.in",
  "rbi.org.in",
  "indiacode.nic.in",
  "pib.gov.in",
  "egazette.gov.in",
];
const FY_PATTERN = /^(?:General|20\d{2}-\d{2})$/;

function contentHash(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}
function normalizedText(text) {
  if (typeof text !== "string") throw new Error("Document must contain text");
  const result = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!result || result.length > MAX_CHARS || result.includes("\0"))
    throw new Error("Document is empty, binary, or too long");
  return result;
}
function validateSourceUrl(value, topic) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("An exact official HTTPS source URL is required");
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const allowed =
    topic === "tax"
      ? PUBLIC_HOSTS.filter((h) => h !== "rbi.org.in")
      : PUBLIC_HOSTS;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !allowed.includes(host) ||
    url.pathname === "/"
  ) {
    throw new Error(
      "Source must be an allowlisted official HTTPS publication URL, not a homepage",
    );
  }
  return url.href;
}
function validateFinancialYear(value) {
  if (typeof value !== "string" || !FY_PATTERN.test(value))
    throw new Error("Use financial year YYYY-YY or General");
  if (
    value !== "General" &&
    (Number(value.slice(0, 4)) + 1) % 100 !== Number(value.slice(5))
  )
    throw new Error("Invalid financial year range");
  return value;
}
function validateMetadata(meta) {
  const title = String(meta.title || "").trim();
  const topic = meta.topic || "tax";
  if (!title || title.length > 200 || !["tax", "literacy"].includes(topic))
    throw new Error("Valid title and topic required");
  const financialYear = validateFinancialYear(meta.financialYear);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.retrievedOn || ""))
    throw new Error("retrievedOn is required in YYYY-MM-DD");
  const retrievedOn = new Date(meta.retrievedOn + "T00:00:00Z");
  if (
    !Number.isFinite(+retrievedOn) ||
    retrievedOn.toISOString().slice(0, 10) !== meta.retrievedOn ||
    +retrievedOn > Date.now() + 86400000
  )
    throw new Error("Invalid retrieval date");
  return {
    title,
    topic,
    financialYear,
    retrievedOn,
    sourceUrl: validateSourceUrl(meta.sourceUrl, topic),
  };
}
function parseFrontMatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match)
    throw new Error("Official documents require explicit source metadata");
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const parsed = line.match(/^([a-zA-Z]+):\s*(.*)$/);
    if (!parsed) continue;
    const [, key, raw] = parsed;
    if (
      !["title", "sourceUrl", "financialYear", "retrievedOn", "topic"].includes(
        key,
      )
    )
      continue;
    if (Object.hasOwn(meta, key)) throw new Error("Duplicate metadata key");
    meta[key] = raw
      .trim()
      .replace(/^"(.*)"$/, "$1")
      .replace(/^'(.*)'$/, "$1");
  }
  return { meta, body: normalizedText(match[2]) };
}
// Each chunk is a contiguous excerpt; long paragraphs are split on whitespace when possible.
function chunkText(input, { maxChunkChars = 1000, overlapChars = 120 } = {}) {
  if (!input || typeof input !== "string" || !input.trim()) return [];
  const text = normalizedText(input);
  if (
    !Number.isInteger(maxChunkChars) ||
    maxChunkChars < 80 ||
    !Number.isInteger(overlapChars) ||
    overlapChars < 0 ||
    overlapChars >= maxChunkChars / 2
  )
    throw new Error("Invalid chunk configuration");
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(text.length, start + maxChunkChars);
    if (end < text.length) {
      const paragraph = text.lastIndexOf("\n\n", end);
      const space = text.lastIndexOf(" ", end);
      const boundary =
        paragraph >= start + maxChunkChars * 0.6 ? paragraph : space;
      if (boundary >= start + maxChunkChars * 0.6) end = boundary;
    }
    const excerpt = text.slice(start, end).trim();
    if (excerpt)
      chunks.push({
        chunkIndex: chunks.length,
        text: excerpt,
        tokenCount: Math.ceil(excerpt.length / 4),
      });
    if (chunks.length > MAX_CHUNKS) throw new Error("Too many document chunks");
    if (end === text.length) break;
    let next = Math.max(start + 1, end - overlapChars);
    if (next < end && !/\s/.test(text[next - 1] || "")) {
      while (next < end && !/\s/.test(text[next])) next++;
    }
    start = next;
  }
  return chunks;
}
function validVector(v) {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every(Number.isFinite) &&
    v.some((x) => x !== 0)
  );
}
function cosineSimilarity(a, b) {
  if (!validVector(a) || !validVector(b) || a.length !== b.length) return null;
  let dot = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  const value = dot / Math.sqrt(aa * bb);
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : null;
}
const STOP = new Set(
  "a an and are as at be can could did do does for from has have how i in is it me my of on or our should that the their this to was what when where which who will with would you your".split(
    " ",
  ),
);
function tokens(text) {
  return (
    String(text)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+(?:[-.][\p{L}\p{N}]+)*/gu) || []
  ).filter((t) => !STOP.has(t));
}
// BM25 over candidates with normalized scores and semantic relevance gate.
function rankChunks(
  query,
  vector,
  rows,
  { threshold = 0.5, topK = 5, lexicalWeight = 0.3 } = {},
) {
  const queryTerms = [...new Set(tokens(query))];
  const termLists = rows.map((r) => tokens(r.text));
  const avg =
    termLists.reduce((n, a) => n + a.length, 0) / Math.max(1, rows.length) || 1;
  const df = new Map(
    queryTerms.map((t) => [t, termLists.filter((a) => a.includes(t)).length]),
  );
  const scored = rows
    .map((r, i) => {
      const semantic = cosineSimilarity(vector, r.embedding);
      if (semantic === null) return null;
      const words = termLists[i];
      const lexical = queryTerms.reduce((sum, t) => {
        const tf = words.filter((w) => w === t).length;
        const idf = Math.log(
          1 + (rows.length - df.get(t) + 0.5) / (df.get(t) + 0.5),
        );
        return (
          sum +
          (tf
            ? (idf * (tf * 2.2)) /
              (tf + 1.2 * (0.25 + (0.75 * words.length) / avg))
            : 0)
        );
      }, 0);
      const coverage = queryTerms.length
        ? queryTerms.filter((t) => words.includes(t)).length / queryTerms.length
        : 0;
      return { ...r, semantic, lexical, coverage };
    })
    .filter(Boolean);
  const maxLex = Math.max(1, ...scored.map((r) => r.lexical));
  return scored
    .filter(
      (r) =>
        r.semantic >= threshold ||
        (lexicalWeight > 0 &&
          r.semantic >= Math.max(0.2, threshold - 0.15) &&
          r.coverage >= 0.75 &&
          queryTerms.length >= 2),
    )
    .map((r) => ({
      ...r,
      score:
        (1 - lexicalWeight) * r.semantic + (lexicalWeight * r.lexical) / maxLex,
    }))
    .sort(
      (a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)),
    )
    .slice(0, topK);
}
function scopeFilter({ scope, userId, topic, financialYear, model }) {
  if (!["public", "private"].includes(scope))
    throw new Error("Invalid retrieval scope");
  if (scope === "private" && !userId)
    throw new Error("Authenticated user required");
  if (financialYear) validateFinancialYear(financialYear);
  return {
    status: "READY",
    embeddingModel: model,
    ...(scope === "public"
      ? { kind: "PUBLIC", scopeKey: "public", ownerId: null }
      : { kind: "PRIVATE", scopeKey: "user:" + userId, ownerId: userId }),
    ...(topic ? { topic } : {}),
    ...(financialYear ? { financialYear } : {}),
  };
}
// No generated text is displayed: model can only choose exact spans from identified chunks.
function validateEvidence(selections, chunks) {
  if (!Array.isArray(selections) || !selections.length || selections.length > 5)
    return [];
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const seen = new Set();
  const out = [];
  for (const s of selections) {
    const chunk = byId.get(s?.chunkId);
    const quote = typeof s?.quote === "string" ? s.quote.trim() : "";
    if (
      !chunk ||
      quote.length < 20 ||
      quote.length > 700 ||
      !chunk.text.includes(quote) ||
      seen.has(chunk.id + "|" + quote)
    )
      return [];
    seen.add(chunk.id + "|" + quote);
    out.push({
      chunkId: chunk.id,
      documentId: chunk.docId,
      title: chunk.title,
      sourceUrl: chunk.sourceUrl || null,
      financialYear: chunk.financialYear,
      retrievedOn: chunk.retrievedOn,
      scope: chunk.scope,
      quote,
      context: chunk.text,
      score: chunk.score,
      chunkIndex: chunk.chunkIndex,
    });
  }
  return out;
}
module.exports = {
  MAX_CHARS,
  MAX_CHUNKS,
  contentHash,
  normalizedText,
  validateMetadata,
  validateSourceUrl,
  validateFinancialYear,
  parseFrontMatter,
  chunkText,
  validVector,
  cosineSimilarity,
  tokens,
  rankChunks,
  scopeFilter,
  validateEvidence,
};
