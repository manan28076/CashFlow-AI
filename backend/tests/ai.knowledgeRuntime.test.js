const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const {
  startEmbeddedWorker,
  stopEmbeddedWorker,
} = require("../src/modules/knowledge/knowledge.runtime");

function fixture() {
  const worker = new EventEmitter();
  const calls = [];
  worker.close = async () => calls.push("worker.close");
  const queue = {
    startWorker: () => {
      calls.push("start");
      return worker;
    },
    close: async () => calls.push("queue.close"),
  };
  const logger = {
    log: (message) => calls.push(message),
    error: (message) => calls.push(message),
  };
  return { worker, queue, logger, calls };
}

test("embedded worker stays disabled unless explicitly enabled", () => {
  const f = fixture();
  assert.equal(startEmbeddedWorker({ ...f, env: { RAG_REDIS_URL: "redis://fixture" } }), null);
  assert.deepEqual(f.calls, []);
});

test("enabled worker without Redis logs a sanitized error and does not stop HTTP", () => {
  const f = fixture();
  assert.equal(startEmbeddedWorker({ ...f, env: { RAG_WORKER_IN_PROCESS: "true" } }), null);
  assert.deepEqual(f.calls, ["[KnowledgeWorker] in-process worker requires a Redis URL."]);
});

test("starts one worker and reports readiness only on the ready event", () => {
  const f = fixture();
  assert.equal(startEmbeddedWorker({
    ...f,
    env: { RAG_WORKER_IN_PROCESS: "true", RAG_REDIS_URL: "redis://fixture" },
  }), f.worker);
  assert.deepEqual(f.calls, ["start"]);
  f.worker.emit("ready");
  assert.deepEqual(f.calls, ["start", "[KnowledgeWorker] in-process indexing worker ready."]);
});

test("supports REDIS_URL fallback; startup failures do not expose credentials", () => {
  const f = fixture();
  f.queue.startWorker = () => { throw new Error("sensitive fixture"); };
  assert.equal(startEmbeddedWorker({
    ...f,
    env: { RAG_WORKER_IN_PROCESS: "true", REDIS_URL: "redis://fixture" },
  }), null);
  assert.deepEqual(f.calls, ["[KnowledgeWorker] unable to start in-process worker."]);
});

test("stops worker before closing shared queue clients", async () => {
  const f = fixture();
  await stopEmbeddedWorker(f.worker, f.queue);
  assert.deepEqual(f.calls, ["worker.close", "queue.close"]);
});

test("closes shared clients even if worker shutdown fails", async () => {
  const f = fixture();
  f.worker.close = async () => { throw new Error("fixture"); };
  await assert.rejects(stopEmbeddedWorker(f.worker, f.queue), /fixture/);
  assert.deepEqual(f.calls, ["queue.close"]);
});
