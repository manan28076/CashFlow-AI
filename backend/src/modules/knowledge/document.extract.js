const { spawn } = require("node:child_process");
const { TextDecoder } = require("node:util");
const path = require("node:path");
const { normalizedText, MAX_CHARS } = require("./rag.core");
const MAX_BYTES = 2 * 1024 * 1024;
function extractPdf(buffer) {
  return new Promise((resolve, reject) => {
    // Text extraction only, never generative OCR; process is bounded and no shell is used.
    const child = spawn(
      "pdftotext",
      ["-f", "1", "-l", "50", "-enc", "UTF-8", "-layout", "-", "-"],
      { stdio: ["pipe", "pipe", "ignore"] },
    );
    let bytes = 0,
      chunks = [],
      done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      error ? reject(error) : resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("PDF extraction timed out"));
    }, 10000);
    child.on("error", () =>
      finish(
        new Error(
          "PDF extraction unavailable. Use a text-based TXT or Markdown export.",
        ),
      ),
    );
    child.stdout.on("data", (data) => {
      bytes += data.length;
      if (bytes > MAX_CHARS * 4) {
        child.kill("SIGKILL");
        finish(new Error("PDF text exceeds allowed size"));
      } else chunks.push(data);
    });
    child.on("close", (code) =>
      code === 0
        ? finish(null, Buffer.concat(chunks).toString("utf8"))
        : finish(
            new Error(
              "PDF could not be extracted; use an unlocked, text-based document",
            ),
          ),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(buffer);
  });
}
async function extractDocument({ buffer, originalname }) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 1 ||
    buffer.length > MAX_BYTES
  )
    throw new Error("File must be between 1 byte and 2 MB");
  const name = path
    .basename(String(originalname || "").replace(/\\/g, "/"))
    .slice(0, 160);
  const ext = path.extname(name).toLowerCase();
  const isPdf = buffer.subarray(0, 5).toString() === "%PDF-";
  let text;
  if (ext === ".pdf" && isPdf) {
    // pdf-lib is already a dependency; reject oversized page counts rather than silently truncating.
    const { PDFDocument } = require("pdf-lib");
    const doc = await PDFDocument.load(buffer, {
      ignoreEncryption: false,
      throwOnInvalidObject: true,
    });
    if (doc.isEncrypted || doc.getPageCount() > 50)
      throw new Error("PDF must be unlocked and at most 50 pages");
    text = await extractPdf(buffer);
  } else if ([".txt", ".md", ".csv"].includes(ext) && !isPdf) {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } else
    throw new Error(
      "Only text-based PDF, UTF-8 TXT, MD and CSV documents are supported",
    );
  return { title: name, body: normalizedText(text) };
}
module.exports = { MAX_BYTES, extractDocument };
