const knowledgeQueue = require("./knowledge.queue");

// The HTTP process can host one BullMQ worker in small deployments. Dedicated
// workers remain supported; leave the flag off when using a separate service.
function startEmbeddedWorker({
  env = process.env,
  queue = knowledgeQueue,
  logger = console,
} = {}) {
  if (env.RAG_WORKER_IN_PROCESS !== "true") return null;
  if (!(env.RAG_REDIS_URL || env.REDIS_URL)) {
    logger.error("[KnowledgeWorker] in-process worker requires a Redis URL.");
    return null;
  }
  try {
    const worker = queue.startWorker();
    worker.once("ready", () =>
      logger.log("[KnowledgeWorker] in-process indexing worker ready."),
    );
    return worker;
  } catch {
    logger.error("[KnowledgeWorker] unable to start in-process worker.");
    return null;
  }
}

async function stopEmbeddedWorker(worker, queue = knowledgeQueue) {
  if (!worker) return;
  try {
    await worker.close();
  } finally {
    await queue.close();
  }
}

module.exports = { startEmbeddedWorker, stopEmbeddedWorker };
