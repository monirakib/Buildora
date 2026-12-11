"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ImagePlus, Plus, ShieldCheck, Trash2, Wrench, X } from "lucide-react";
import {
  MAX_CLAIM_PHOTOS,
  type Aftercare,
  type AftercareWarranty,
  type MaintenanceState,
  type WarrantyState,
} from "@buildora/shared";
import {
  addMaintenanceTask,
  completeMaintenanceTask,
  getAftercare,
  makeWarrantyClaim,
  removeMaintenanceTask,
  resolveWarrantyClaim,
} from "@/lib/apiAftercare";
import { ApiError, uploadImage } from "@/lib/api";
import { formatDate } from "@/components/app/projectStatus";
import { surfaceClass } from "@/components/ui/surface";
import { Alert } from "@/components/ui/Alert";

const cardClass = `${surfaceClass} p-5 sm:p-6`;

const inputClass =
  "block w-full rounded-xl border border-stone-300/80 bg-white/70 px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5 dark:text-slate-100";

const WARRANTY_TONE: Record<WarrantyState, string> = {
  ACTIVE: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  EXPIRING: "bg-amber-400/20 text-amber-800 dark:text-amber-300",
  EXPIRED: "bg-black/10 text-stone-500 dark:bg-white/10 dark:text-slate-400",
};

const TASK_TONE: Record<MaintenanceState, string> = {
  OK: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  DUE_SOON: "bg-amber-400/20 text-amber-800 dark:text-amber-300",
  OVERDUE: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

function warrantyLabel(w: AftercareWarranty): string {
  if (w.state === "EXPIRED") return `Ran out ${formatDate(w.expiresAt)}`;
  if (w.state === "EXPIRING") return `Runs out in ${w.daysLeft} day${w.daysLeft === 1 ? "" : "s"}`;
  return `Until ${formatDate(w.expiresAt)}`;
}

/**
 * Aftercare, once the handover is accepted: each warranty with a claim
 * button, the claims made, and the maintenance checklist. Reminders for all
 * of it arrive as notifications; this is where the owner acts on them.
 */
export function AftercareSection({ projectId, token }: { projectId: string; token: string }) {
  const [care, setCare] = useState<Aftercare | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [claiming, setClaiming] = useState<number | null>(null);
  const [newTask, setNewTask] = useState({ title: "", intervalMonths: "12" });

  const load = useCallback(async () => {
    try {
      setCare(await getAftercare(token, projectId));
    } catch (err) {
      // 404: not the owner. 409: not handed over yet. Either way, nothing to show.
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) setCare(null);
      else setError(err instanceof Error ? err.message : "Couldn't load aftercare");
    }
  }, [token, projectId]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(fn: () => Promise<unknown>, done?: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (done) setNotice(done);
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!care) return error ? <Alert>{error}</Alert> : null;

  return (
    <section>
      <h2 className="display-title text-2xl">Aftercare</h2>
      <div className={`mt-4 flex flex-col gap-8 ${cardClass}`}>
        {error && <Alert>{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        {/* Warranties */}
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4" /> Warranties
          </h3>
          {care.warranties.length === 0 ? (
            <p className="mt-2 text-sm text-stone-500 dark:text-slate-400">
              No warranties were recorded in the handover.
            </p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {care.warranties.map((w) => (
                <li
                  key={w.index}
                  className="rounded-xl border border-stone-300/60 bg-white/60 p-4 dark:border-white/10 dark:bg-white/5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-stone-900 dark:text-slate-100">
                        {w.item}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-slate-400">{w.provider}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${WARRANTY_TONE[w.state]}`}
                    >
                      {warrantyLabel(w)}
                    </span>
                  </div>
                  {w.state !== "EXPIRED" && claiming !== w.index && (
                    <button
                      type="button"
                      onClick={() => setClaiming(w.index)}
                      className="mt-3 rounded-full border border-stone-300 px-3 py-1 text-xs font-bold text-stone-700 dark:border-white/15 dark:text-slate-300"
                    >
                      Make a claim
                    </button>
                  )}
                  {claiming === w.index && (
                    <ClaimForm
                      token={token}
                      busy={busy}
                      hasContractor={care.hasContractor}
                      onCancel={() => setClaiming(null)}
                      onSubmit={(input) =>
                        run(
                          () =>
                            makeWarrantyClaim(token, projectId, {
                              ...input,
                              warrantyIndex: w.index,
                            }),
                          "Claim sent."
                        ).then((ok) => {
                          if (ok) setClaiming(null);
                        })
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          )}

          {care.claims.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-bold tracking-wider text-stone-500 uppercase dark:text-slate-400">
                Claims
              </p>
              <ul className="mt-2 flex flex-col gap-2">
                {care.claims.map((c) => (
                  <li key={c.id} className="text-sm text-stone-700 dark:text-slate-300">
                    <span className="font-semibold">{c.item}</span>, {formatDate(c.createdAt)}:{" "}
                    {c.description}
                    <span className="block text-xs text-stone-500 dark:text-slate-400">
                      Sent to{" "}
                      {[c.notifiedContractor && "your contractor", c.sentToEmail]
                        .filter(Boolean)
                        .join(" and ")}
                      {c.status === "RESOLVED"
                        ? `. Resolved: ${c.resolutionNote}`
                        : ". Waiting for a fix."}
                    </span>
                    {c.status === "OPEN" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const note = window.prompt("What was done to fix it?");
                          if (note && note.trim().length >= 3) {
                            run(() => resolveWarrantyClaim(token, projectId, c.id, note.trim()));
                          }
                        }}
                        className="mt-1 text-xs font-bold text-amber-700 hover:underline disabled:opacity-60 dark:text-amber-400"
                      >
                        Mark fixed
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Maintenance */}
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-slate-100">
            <Wrench className="h-4 w-4" /> Maintenance
          </h3>
          <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
            Mark a job done and it comes round again after its interval. You&apos;ll get a reminder
            a week before each one is due.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {care.tasks.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-stone-300/60 bg-white/60 p-3 dark:border-white/10 dark:bg-white/5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                    {t.title}
                  </p>
                  {t.note && <p className="text-xs text-stone-500 dark:text-slate-400">{t.note}</p>}
                  <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
                    Every {t.intervalMonths} month{t.intervalMonths === 1 ? "" : "s"}
                    {t.lastDoneAt && ` · last done ${formatDate(t.lastDoneAt)}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TASK_TONE[t.state]}`}
                  >
                    {t.state === "OVERDUE" ? "Overdue since " : "Due "}
                    {formatDate(t.nextDueAt)}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    title="Done today"
                    aria-label={`Mark ${t.title} done today`}
                    onClick={() => run(() => completeMaintenanceTask(token, projectId, t.id))}
                    className="grid h-8 w-8 place-items-center rounded-full bg-emerald-500 text-white disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    title="Remove"
                    aria-label={`Remove ${t.title}`}
                    onClick={() => {
                      if (window.confirm(`Remove "${t.title}" from the checklist?`)) {
                        run(() => removeMaintenanceTask(token, projectId, t.id));
                      }
                    }}
                    className="grid h-8 w-8 place-items-center rounded-full border border-stone-300 text-stone-500 disabled:opacity-60 dark:border-white/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              run(() =>
                addMaintenanceTask(token, projectId, {
                  title: newTask.title.trim(),
                  intervalMonths: Number(newTask.intervalMonths),
                })
              ).then((ok) => {
                if (ok) setNewTask({ title: "", intervalMonths: "12" });
              });
            }}
          >
            <input
              value={newTask.title}
              onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
              placeholder="Add your own job, e.g. Generator servicing"
              className={`${inputClass} flex-1`}
              required
              minLength={3}
            />
            <select
              value={newTask.intervalMonths}
              onChange={(e) => setNewTask({ ...newTask, intervalMonths: e.target.value })}
              className={`${inputClass} sm:w-40`}
              aria-label="How often"
            >
              <option value="1">Every month</option>
              <option value="3">Every 3 months</option>
              <option value="6">Every 6 months</option>
              <option value="12">Every year</option>
              <option value="24">Every 2 years</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-full btn-secondary px-5 py-2 text-sm disabled:opacity-60"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

function ClaimForm({
  token,
  busy,
  hasContractor,
  onCancel,
  onSubmit,
}: {
  token: string;
  busy: boolean;
  hasContractor: boolean;
  onCancel: () => void;
  onSubmit: (input: {
    description: string;
    photoUrls: string[];
    notifyContractor: boolean;
    toEmail?: string;
  }) => void;
}) {
  const [description, setDescription] = useState("");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [notifyContractor, setNotifyContractor] = useState(hasContractor);
  const [toEmail, setToEmail] = useState("");

  async function addPhoto(file: File) {
    setUploading(true);
    setUploadError(null);
    try {
      const url = await uploadImage(token, file);
      setPhotoUrls((urls) => [...urls, url]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          description: description.trim(),
          photoUrls,
          notifyContractor,
          toEmail: toEmail.trim() || undefined,
        });
      }}
    >
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="What's wrong, and where? For example: water comes through the top-floor bedroom ceiling after heavy rain."
        rows={3}
        required
        minLength={10}
        className={inputClass}
      />

      <div className="flex flex-wrap items-center gap-2">
        {photoUrls.map((url) => (
          <span key={url} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary-hosted */}
            <img src={url} alt="Claim photo" className="h-16 w-16 rounded-lg object-cover" />
            <button
              type="button"
              aria-label="Remove photo"
              onClick={() => setPhotoUrls((urls) => urls.filter((u) => u !== url))}
              className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-stone-900 text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {photoUrls.length < MAX_CLAIM_PHOTOS && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700 dark:border-white/15 dark:text-slate-300">
            <ImagePlus className="h-3.5 w-3.5" /> {uploading ? "Uploading…" : "Add a photo"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) addPhoto(file);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      {uploadError && <p className="text-xs text-rose-600">{uploadError}</p>}

      {hasContractor && (
        <label className="flex items-center gap-2 text-sm text-stone-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={notifyContractor}
            onChange={(e) => setNotifyContractor(e.target.checked)}
          />
          Tell my contractor on Buildora
        </label>
      )}
      <input
        type="email"
        value={toEmail}
        onChange={(e) => setToEmail(e.target.value)}
        placeholder="The provider's email (optional)"
        className={inputClass}
      />

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || uploading || (!notifyContractor && !toEmail.trim())}
          className="rounded-full btn-primary px-5 py-2 text-sm disabled:opacity-60"
        >
          Send claim
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full btn-secondary px-5 py-2 text-sm"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
