const express = require("express");
const multer = require("multer");
const { rateLimit } = require("express-rate-limit");
const prisma = require("../../lib/prisma");
const AppError = require("../../errors/AppError");
const { protect } = require("../../middlewares/auth.middleware");
const { MAX_BYTES, extractDocument } = require("./document.extract");
const { contentHash } = require("./rag.core");
const { getRagService, config } = require("./rag.service");
const { enqueue } = require("./knowledge.queue");

const router = express.Router();
router.use(protect);
router.use(
  rateLimit({
    windowMs: 60000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 2, fieldSize: 100 },
}).single("document");
const metaSelect = {
  id: true,
  title: true,
  status: true,
  errorCode: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { chunks: true } },
};
function displayStatus(doc) {
  if (!doc) return doc;
  const { embeddingModel, ...rest } = doc;
  return rest.status === "READY" && embeddingModel !== config().modelKey
    ? { ...rest, status: "NEEDS_REINDEX" }
    : rest;
}
const scoped = (userId) => ({
  kind: "PRIVATE",
  scopeKey: "user:" + userId,
  ownerId: userId,
});

router.get("/documents", async (req, res) => {
  const documents = await prisma.knowledgeDoc.findMany({
    where: scoped(req.user.id),
    select: { ...metaSelect, embeddingModel: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  res.json({ success: true, data: documents.map(displayStatus) });
});
async function schedule(doc, userId) {
  if (process.env.RAG_REDIS_URL || process.env.REDIS_URL) {
    try {
      await enqueue(doc.id);
    } catch {
      await prisma.knowledgeDoc.updateMany({
        where: { ...scoped(userId), id: doc.id, status: "PENDING" },
        data: { status: "FAILED", errorCode: "QUEUE_UNAVAILABLE" },
      });
      throw new AppError(
        "Document saved, but the indexing queue is unavailable. Retry from the document list.",
        503,
      );
    }
  } else if (process.env.RAG_INLINE_INDEXING === "true") {
    // Explicit local-development fallback. Never silently invent a completed job.
    try {
      await getRagService().indexPrivate(doc.id);
    } catch {}
  } else {
    await prisma.knowledgeDoc.updateMany({
      where: { ...scoped(userId), id: doc.id, status: "PENDING" },
      data: { status: "FAILED", errorCode: "QUEUE_UNAVAILABLE" },
    });
    throw new AppError(
      "Indexing worker is not configured. Set RAG_REDIS_URL and run the worker, then retry.",
      503,
    );
  }
  return prisma.knowledgeDoc.findFirst({
    where: { ...scoped(userId), id: doc.id },
    select: metaSelect,
  });
}
router.post(
  "/documents",
  (req, res, next) =>
    upload(req, res, (err) =>
      err
        ? next(
            new AppError(
              "Upload failed. Use one supported file up to 2 MB.",
              400,
            ),
          )
        : next(),
    ),
  async (req, res) => {
    if (req.body.consent !== "true")
      throw new AppError(
        "Confirm document processing by the AI provider before upload.",
        400,
      );
    if (!req.file) throw new AppError("Choose a document.", 400);
    let parsed;
    try {
      parsed = await extractDocument(req.file);
    } catch (e) {
      throw new AppError(e.message, 400);
    }
    const userId = req.user.id,
      hash = contentHash(parsed.body);
    const unique = {
      scopeKey_contentHash: { scopeKey: "user:" + userId, contentHash: hash },
    };
    let result;
    try {
      result = await prisma.$transaction(async (tx) => {
        // Serialize quota checks for this authenticated owner; duplicate bodies do not create a second document.
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
        const existing = await tx.knowledgeDoc.findUnique({
          where: unique,
          select: { ...metaSelect, embeddingModel: true },
        });
        if (existing) {
          if (
            existing.status === "READY" &&
            existing.embeddingModel !== config().modelKey
          ) {
            const doc = await tx.knowledgeDoc.update({
              where: { id: existing.id },
              data: {
                status: "PENDING",
                rawText: parsed.body,
                errorCode: null,
              },
              select: metaSelect,
            });
            return { doc, created: true };
          }
          return { doc: displayStatus(existing), created: false };
        }
        const count = await tx.knowledgeDoc.count({ where: scoped(userId) });
        if (count >= 10)
          throw new AppError(
            "Document limit reached (10). Delete a document first.",
            409,
          );
        const doc = await tx.knowledgeDoc.create({
          data: {
            ...scoped(userId),
            title: parsed.title,
            sourceUrl: "",
            topic: "private",
            financialYear: "General",
            retrievedOn: new Date(),
            contentHash: hash,
            rawText: parsed.body,
            status: "PENDING",
          },
          select: metaSelect,
        });
        return { doc, created: true };
      });
    } catch (err) {
      if (err.statusCode) throw err;
      throw new AppError("Could not save document.", 500);
    }
    const doc = result.created
      ? await schedule(result.doc, userId)
      : result.doc;
    res.status(result.created ? 202 : 200).json({ success: true, data: doc });
  },
);
router.post("/documents/:id/retry", async (req, res) => {
  const userId = req.user.id;
  const changed = await prisma.knowledgeDoc.updateMany({
    where: {
      ...scoped(userId),
      id: req.params.id,
      status: "FAILED",
      rawText: { not: null },
    },
    data: { status: "PENDING", errorCode: null },
  });
  if (!changed.count) throw new AppError("Retryable document not found.", 404);
  const doc = await schedule({ id: req.params.id }, userId);
  res.status(202).json({ success: true, data: doc });
});
router.delete("/documents/:id", async (req, res) => {
  const deleted = await prisma.knowledgeDoc.deleteMany({
    where: { ...scoped(req.user.id), id: req.params.id },
  });
  if (!deleted.count) throw new AppError("Document not found.", 404);
  res.json({ success: true, data: { deleted: true } });
});
module.exports = router;
