require("dotenv").config();
const {
  startWorker,
  close,
} = require("../src/modules/knowledge/knowledge.queue");
const prisma = require("../src/lib/prisma");
const worker = startWorker();
console.log("Knowledge indexing worker started.");
async function shutdown() {
  await worker.close();
  await close();
  await prisma.$disconnect();
}
process.once("SIGTERM", () => shutdown().then(() => process.exit(0)));
process.once("SIGINT", () => shutdown().then(() => process.exit(0)));
