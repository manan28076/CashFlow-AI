import { useCallback, useEffect, useState } from "react";
import { aiService } from "../../services/ai.service";
import type { KnowledgeDocument } from "../../types/ai";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { FileText, RefreshCw, Trash2, Upload } from "lucide-react";

export const KnowledgeDocuments = () => {
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      setDocs(await aiService.listDocuments());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load documents");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const pending = docs.some(
    (d) => d.status === "PENDING" || d.status === "PROCESSING",
  );
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [pending, refresh]);
  async function upload() {
    if (!file || !consent) return;
    setBusy(true);
    setError("");
    try {
      await aiService.uploadDocument(file);
      setFile(null);
      setConsent(false);
      setFileKey((k) => k + 1);
      await refresh();
    } catch (e) {
      await refresh();
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }
  async function action(id: string, retry: boolean) {
    if (!retry && !window.confirm("Delete this document and its indexed text?"))
      return;
    setBusy(true);
    setError("");
    try {
      if (retry) await aiService.retryDocument(id);
      else await aiService.removeDocument(id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="p-4 sm:p-5 border border-stone-200 dark:border-blue-900/40">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileText size={20} />
          <h3 className="font-semibold text-sm text-stone-900 dark:text-white">
            My knowledge documents
          </h3>
        </div>
        <Button
          variant="ghost"
          onClick={refresh}
          disabled={busy}
          className="p-2"
          aria-label="Refresh documents"
        >
          <RefreshCw size={14} />
        </Button>
      </div>
      <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
        Add documents to query them in My documents mode. TXT, MD, CSV or
        text-based PDF, up to 2 MB and 10 files.
      </p>
      <div className="mt-3 space-y-2">
        <input
          key={fileKey}
          type="file"
          aria-label="Choose financial document"
          accept=".txt,.md,.csv,.pdf"
          disabled={busy}
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="block w-full text-sm text-stone-700 dark:text-slate-300"
        />
        <label className="flex items-start gap-2 text-xs text-stone-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5"
          />
          I agree to send extracted document text to the configured AI provider
          for embedding and evidence selection. Remove account numbers or
          sensitive information before uploading.
        </label>
        <Button
          onClick={upload}
          disabled={!file || !consent || busy}
          isLoading={busy}
          className="text-xs py-1.5"
        >
          <Upload size={14} /> Upload document
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {loading ? (
        <p className="mt-3 text-xs text-stone-500">Loading documents…</p>
      ) : docs.length === 0 ? (
        <p className="mt-3 text-xs text-stone-500">
          No private documents indexed yet.
        </p>
      ) : (
        <div className="mt-4 space-y-2">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-slate-700 p-2.5"
            >
              <div className="min-w-0">
                <p
                  className="truncate text-xs font-semibold text-stone-800 dark:text-slate-100"
                  title={doc.title}
                >
                  {doc.title}
                </p>
                <p className="text-[11px] text-stone-500 dark:text-slate-400">
                  {doc.status === "READY"
                    ? doc._count.chunks + " indexed chunks"
                    : doc.status === "FAILED"
                      ? "Indexing failed"
                      : doc.status === "NEEDS_REINDEX"
                        ? "Re-upload to index with the current model"
                        : doc.status.toLowerCase().replaceAll("_", " ")}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {doc.status === "FAILED" && (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => action(doc.id, true)}
                    className="p-2"
                    aria-label="Retry indexing"
                  >
                    <RefreshCw size={14} />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => action(doc.id, false)}
                  className="p-2"
                  aria-label="Delete document"
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};
