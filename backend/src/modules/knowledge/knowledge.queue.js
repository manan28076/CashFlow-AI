const { Queue, Worker } = require("bullmq");
const IORedis = require("ioredis");
const QUEUE_NAME = "cashflow-private-knowledge";
let queueClient, queueRedis, cacheClient;
function connection(worker = false) {
  if (!(process.env.RAG_REDIS_URL || process.env.REDIS_URL))
    throw new Error("Background knowledge worker is not configured");
  return new IORedis(process.env.RAG_REDIS_URL || process.env.REDIS_URL, {
    maxRetriesPerRequest: worker ? null : 1,
    enableOfflineQueue: worker,
    connectTimeout: 5000,
    lazyConnect: true,
    ...(!worker
      ? {
          retryStrategy: (times) =>
            times > 2 ? null : Math.min(250 * times, 1000),
        }
      : {}),
  });
}
function queue() {
  if (!queueClient) {
    queueRedis = connection();
    queueRedis.on("error", () => {});
    queueClient = new Queue(QUEUE_NAME, { connection: queueRedis });
    queueClient.on("error", () => {});
  }
  return queueClient;
}
function cache() {
  if (!cacheClient) {
    cacheClient = connection();
    cacheClient.on("error", () => {});
  }
  return cacheClient;
}
async function enqueue(docId) {
  const q = queue();
  let timeout;
  try {
    await Promise.race([
      q.waitUntilReady(),
      new Promise((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Queue connection timed out")),
          6000,
        );
      }),
    ]);
    // Queue contains an opaque database ID, never private text or embeddings.
    return await q.add(
      "index",
      { docId },
      {
        jobId: docId,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  } catch (error) {
    // A failed producer connection must not poison all future retries.
    if (queueClient === q) {
      const redis = queueRedis;
      queueClient = null;
      queueRedis = null;
      redis?.disconnect();
      q.close().catch(() => {});
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
async function close() {
  if (queueClient) await queueClient.close().catch(() => {});
  queueRedis?.disconnect();
  cacheClient?.disconnect();
  queueClient = null;
  queueRedis = null;
  cacheClient = null;
}
function startWorker() {
  const { getRagService } = require("./rag.service");
  const redis = connection(true);
  redis.on("error", () => {});
  const worker = new Worker(
    QUEUE_NAME,
    (job) => getRagService().indexPrivate(job.data.docId),
    { connection: redis, concurrency: 2 },
  );
  // BullMQ does not own the provided ioredis connection. Release it on close.
  worker.once("closed", () => redis.disconnect());
  worker.on("error", () => console.error("[KnowledgeWorker] unavailable"));
  worker.on("failed", () =>
    console.error("[KnowledgeWorker] indexing attempt failed"),
  );
  return worker;
}
module.exports = { enqueue, cache, startWorker, close };
