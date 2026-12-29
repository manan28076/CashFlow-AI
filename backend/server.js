const { PORT } = require("./src/config/env");
const app = require("./app");
const { initSubscriptionCron } = require("./src/jobs/subscriptionCron");
const { initProactiveCron } = require("./src/jobs/proactiveCron");
const {
  startEmbeddedWorker,
  stopEmbeddedWorker,
} = require("./src/modules/knowledge/knowledge.runtime");

const server = app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  initSubscriptionCron();
  initProactiveCron();

  const worker = startEmbeddedWorker();
  if (!worker) return;

  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    // Stop accepting requests and finish current indexing work before closing
    // connections. Bound shutdown in case an external dependency is unavailable.
    const deadline = setTimeout(() => {
      console.error("[KnowledgeWorker] graceful shutdown timed out.");
      process.exit(1);
    }, 25000);
    deadline.unref();
    try {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await stopEmbeddedWorker(worker);
      await require("./src/lib/prisma").$disconnect();
      clearTimeout(deadline);
      process.exit(0);
    } catch {
      clearTimeout(deadline);
      console.error("[KnowledgeWorker] graceful shutdown failed.");
      process.exit(1);
    }
  }
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
});
