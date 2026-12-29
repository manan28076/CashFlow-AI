const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient({
  // Avoid leaking private document contents or query parameters through application logs.
  log: [],
});

module.exports = prisma;