"use client";

import { useCallback, useEffect, useState } from "react";
import type { RuleDocumentSummary } from "@buildora/shared";
import { deleteRuleDocument, listRuleDocuments, uploadRuleDocument } from "@/lib/apiAdmin";
import { useSession } from "@/store/useSession";
import { AdminShell } from "@/components/admin/AdminShell";
import { timeAgo } from "@/components/admin/format";
import { LoadError } from "@/components/ui/LoadError";

const fieldClass =
  "w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-stone-500";

const cardClass =
  "rounded-2xl border border-stone-200/80 bg-white/70 p-5 backdrop-blur-xl dark:border-white/10 dark:bg-white/6";

/**
 * The building rule documents (RAJUK, DAP, building code) the assistant answers
 * from. Upload a PDF or text file; remove one when it is replaced.
 */
export default function AdminRulebookPage() {
  const token = useSession((s) => s.token);
  const [documents, setDocuments] = useState<RuleDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setDocuments(await listRuleDocuments(token));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError(null);
    try {
      // The form's field names are the ones the API expects.
      await uploadRuleDocument(token!, new FormData(form));
      form.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the document");
    } finally {
      setBusy(false);
    }
  }

  async function remove(doc: RuleDocumentSummary) {
    if (!window.confirm(`Remove "${doc.title}"? The assistant will stop using it.`)) return;
    setError(null);
    try {
      await deleteRuleDocument(token!, doc.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't remove the document");
    }
  }

  return (
    <AdminShell
      title="Rule documents"
      subtitle="What the assistant quotes when asked about building rules"
    >
      {error && <p className="mb-4 alert alert-danger">{error}</p>}

      <form onSubmit={upload} className={cardClass}>
        <h2 className="mb-4 text-sm font-extrabold">Add a document</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            name="title"
            required
            minLength={3}
            maxLength={160}
            placeholder="Title, e.g. Building Construction Rules"
            className={fieldClass}
          />
          <input
            name="authority"
            maxLength={80}
            placeholder="Issued by, e.g. RAJUK (optional)"
            className={fieldClass}
          />
          <label className="text-xs font-bold text-stone-500 dark:text-stone-400">
            In force from (optional)
            <input name="effectiveDate" type="date" className={`mt-1 ${fieldClass}`} />
          </label>
          <label className="text-xs font-bold text-stone-500 dark:text-stone-400">
            PDF, .txt or .md, up to 10 MB
            <input
              name="file"
              type="file"
              required
              accept=".pdf,.txt,.md"
              className={`mt-1 ${fieldClass}`}
            />
          </label>
        </div>
        <button type="submit" disabled={busy} className="mt-4 btn-primary px-6 py-2.5 text-sm">
          {busy ? "Reading the document…" : "Add document"}
        </button>
        <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
          The text is sent to Google to make it searchable. Upload public rule documents only. A
          long one can take a few minutes.
        </p>
      </form>

      <section className={`mt-5 ${cardClass}`}>
        <h2 className="mb-3 text-sm font-extrabold">Documents</h2>
        {loadFailed ? (
          <LoadError message="Couldn't load the documents." onRetry={() => void load()} />
        ) : loading ? (
          <p className="text-sm text-stone-500">Loading…</p>
        ) : documents.length === 0 ? (
          <p className="text-sm text-stone-600 dark:text-stone-400">
            None yet. Until you add one, the assistant says rules aren&apos;t covered.
          </p>
        ) : (
          <ul className="divide-y divide-black/10 dark:divide-white/10">
            {documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{doc.title}</p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {[
                      doc.authority,
                      doc.effectiveDate && `in force from ${doc.effectiveDate}`,
                      `${doc.pageCount} page(s), ${doc.passageCount} passage(s)`,
                      `added ${timeAgo(doc.createdAt)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void remove(doc)}
                  className="text-xs font-bold text-rose-600 underline underline-offset-2 dark:text-rose-400"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminShell>
  );
}
