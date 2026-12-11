"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, FileText, HelpCircle, Loader2, RefreshCw, Trash2, Upload, X } from "lucide-react";
import {
  LAND_DOC_LABELS,
  LandDocKind,
  LandReadStatus,
  type LandAreaUnit,
  type LandCheckStatus,
  type LandDocument,
} from "@buildora/shared";
import {
  addLandDoc,
  getLandVault,
  removeLandDoc,
  rereadLandDoc,
  updateLandDoc,
  type LandVault,
} from "@/lib/apiLandVault";
import { isNotVisible, uploadDocument } from "@/lib/api";
import { surfaceClass } from "@/components/ui/surface";
import { Alert } from "@/components/ui/Alert";

const cardClass = `${surfaceClass} p-5 sm:p-6`;

const inputClass =
  "block w-full rounded-xl border border-stone-300/80 bg-white/70 px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5 dark:text-slate-100";

const UNITS: LandAreaUnit[] = ["KATHA", "DECIMAL", "BIGHA", "ACRE", "SQFT", "OJUTANGSHO"];

const READ_LABEL: Record<LandReadStatus, string> = {
  [LandReadStatus.NOT_READ]: "Type the details",
  [LandReadStatus.READING]: "Reading…",
  [LandReadStatus.READ]: "Read",
  [LandReadStatus.UNREADABLE]: "Couldn't read",
  [LandReadStatus.FAILED]: "Reading failed",
};

const CHECK_STYLE: Record<LandCheckStatus, { icon: typeof Check; tone: string }> = {
  PASS: { icon: Check, tone: "bg-emerald-500 text-white" },
  FAIL: { icon: X, tone: "bg-rose-500 text-white" },
  UNKNOWN: {
    icon: HelpCircle,
    tone: "bg-stone-300 text-stone-700 dark:bg-white/15 dark:text-slate-300",
  },
};

/**
 * The land papers a RAJUK application needs, in one place.
 *
 * The owner uploads each paper; Gemini reads the owner's name, dag number,
 * area and (on a tax receipt) the year paid; the server checks them against
 * the project and against each other and scores how ready the set is. Every
 * value can be corrected by hand, and a correction is never overwritten.
 */
export function LandVaultSection({ projectId, token }: { projectId: string; token: string }) {
  const [vault, setVault] = useState<LandVault | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<LandDocKind>(LandDocKind.DEED);
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setVault(await getLandVault(token, projectId));
    } catch (err) {
      // Someone who isn't the owner, architect or engineer simply doesn't see it.
      if (isNotVisible(err)) setHidden(true);
      else setError(err instanceof Error ? err.message : "Couldn't load the land papers");
    }
  }, [token, projectId]);

  useEffect(() => {
    load();
  }, [load]);

  // Readings run in the background on the server; check back while any is going.
  const reading = vault?.documents.some((d) => d.readStatus === LandReadStatus.READING);
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [reading, load]);

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (hidden || !vault) return null;
  const { documents, assessment, canEdit } = vault;

  return (
    <section>
      <h2 className="display-title text-2xl">Land papers</h2>
      <div className={`mt-4 ${cardClass}`}>
        {error && <Alert className="mb-4">{error}</Alert>}

        {/* Readiness score and the checks behind it */}
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-sm font-bold text-stone-900 dark:text-slate-100">
            Ready for the RAJUK application
          </p>
          <p className="text-2xl font-extrabold text-stone-900 dark:text-slate-100">
            {assessment.score}%
          </p>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ${
              assessment.score >= 80 ? "bg-emerald-500" : "bg-amber-400"
            }`}
            style={{ width: `${assessment.score}%` }}
          />
        </div>
        <ul className="mt-4 flex flex-col gap-2">
          {assessment.checks.map((c) => {
            const style = CHECK_STYLE[c.status];
            return (
              <li key={c.key} className="flex items-start gap-2.5 text-sm">
                <span
                  className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${style.tone}`}
                >
                  <style.icon className="h-3 w-3" />
                </span>
                <span className="min-w-0">
                  <span className="font-semibold text-stone-900 dark:text-slate-100">
                    {c.label}
                  </span>
                  <span className="block text-xs text-stone-500 dark:text-slate-400">
                    {c.detail}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>

        {assessment.tax && assessment.tax.state !== "CURRENT" && (
          <Alert tone={assessment.tax.state === "LAPSED" ? "danger" : "warning"} className="mt-4">
            {assessment.tax.state === "LAPSED"
              ? `Your newest land tax receipt covers up to ${assessment.tax.paidThrough}. Pay this year's tax and upload the new receipt.`
              : `Your land tax receipt stops being current on ${assessment.tax.paidThrough}. You'll get a reminder.`}
          </Alert>
        )}

        {/* Upload, for the owner */}
        {canEdit && (
          <form
            className="mt-6 flex flex-col gap-2 border-t border-black/5 pt-5 sm:flex-row sm:items-center dark:border-white/10"
            onSubmit={(e) => {
              e.preventDefault();
              if (!file) return;
              run(async () => {
                const fileUrl = await uploadDocument(token, file);
                await addLandDoc(token, projectId, { kind, fileUrl });
              }).then((ok) => {
                if (ok) setFile(null);
              });
            }}
          >
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as LandDocKind)}
              className={`${inputClass} sm:w-64`}
              aria-label="Which paper"
            >
              {Object.values(LandDocKind).map((k) => (
                <option key={k} value={k}>
                  {LAND_DOC_LABELS[k]}
                </option>
              ))}
            </select>
            <input
              type="file"
              accept="application/pdf,image/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="min-w-0 flex-1 text-sm text-stone-600 file:mr-3 file:rounded-full file:border-0 file:bg-stone-900 file:px-4 file:py-2 file:text-xs file:font-bold file:text-white dark:text-slate-400"
              aria-label="Scan or photo of the paper"
            />
            <button
              type="submit"
              disabled={busy || !file}
              className="inline-flex items-center justify-center gap-1.5 rounded-full btn-primary px-5 py-2 text-sm disabled:opacity-60"
            >
              <Upload className="h-4 w-4" /> {busy ? "Uploading…" : "Add"}
            </button>
          </form>
        )}

        {/* The papers */}
        {documents.length > 0 && (
          <ul className="mt-6 flex flex-col gap-3">
            {documents.map((doc) =>
              editing === doc.id ? (
                <EditForm
                  key={doc.id}
                  doc={doc}
                  busy={busy}
                  onCancel={() => setEditing(null)}
                  onSave={(edit) =>
                    run(() => updateLandDoc(token, projectId, doc.id, edit)).then((ok) => {
                      if (ok) setEditing(null);
                    })
                  }
                />
              ) : (
                <DocCard
                  key={doc.id}
                  doc={doc}
                  canEdit={canEdit}
                  busy={busy}
                  onEdit={() => setEditing(doc.id)}
                  onReread={() => run(() => rereadLandDoc(token, projectId, doc.id))}
                  onRemove={() => {
                    if (window.confirm(`Remove "${doc.title}" from the vault?`)) {
                      run(() => removeLandDoc(token, projectId, doc.id));
                    }
                  }}
                />
              )
            )}
          </ul>
        )}

        <p className="mt-5 text-xs text-stone-500 dark:text-slate-500">
          The reading saves typing and catches mismatches. It can&apos;t tell a genuine deed from a
          forged one; only the land office can.
        </p>
      </div>
    </section>
  );
}

function DocCard({
  doc,
  canEdit,
  busy,
  onEdit,
  onReread,
  onRemove,
}: {
  doc: LandDocument;
  canEdit: boolean;
  busy: boolean;
  onEdit: () => void;
  onReread: () => void;
  onRemove: () => void;
}) {
  const f = doc.fields;
  const facts: [string, string | undefined][] = [
    ["Owner", f.ownerName],
    ["Dag", f.dagNumber],
    ["Khatian", f.khatianNumber],
    ["Mouza", f.mouza],
    [
      "Area",
      f.areaValue !== undefined && f.areaUnit
        ? `${f.areaValue} ${f.areaUnit.toLowerCase()}`
        : undefined,
    ],
    ["Tax paid up to", f.taxPaidThrough],
  ];
  const shown = facts.filter(([, value]) => value);

  return (
    <li className="rounded-xl border border-stone-300/60 bg-white/60 p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <a
            href={doc.fileUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-900 hover:underline dark:text-slate-100"
          >
            <FileText className="h-4 w-4 shrink-0" /> {doc.title}
          </a>
          <p className="text-xs text-stone-500 dark:text-slate-400">{LAND_DOC_LABELS[doc.kind]}</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-black/5 px-2.5 py-0.5 text-xs font-semibold text-stone-600 dark:bg-white/10 dark:text-slate-300">
          {doc.readStatus === LandReadStatus.READING && (
            <Loader2 className="h-3 w-3 animate-spin" />
          )}
          {doc.editedByOwner ? "Checked by you" : READ_LABEL[doc.readStatus]}
        </span>
      </div>

      {doc.readNote && (
        <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
          {doc.readNote}
        </p>
      )}

      {shown.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
          {shown.map(([label, value]) => (
            <div key={label}>
              <dt className="text-stone-500 dark:text-slate-400">{label}</dt>
              <dd className="font-semibold break-words text-stone-900 dark:text-slate-100">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {canEdit && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            className="rounded-full border border-stone-300 px-3 py-1 text-xs font-bold text-stone-700 disabled:opacity-60 dark:border-white/15 dark:text-slate-300"
          >
            Correct details
          </button>
          {(doc.readStatus === LandReadStatus.FAILED ||
            doc.readStatus === LandReadStatus.UNREADABLE ||
            doc.readStatus === LandReadStatus.READ) && (
            <button
              type="button"
              onClick={onReread}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-full border border-stone-300 px-3 py-1 text-xs font-bold text-stone-700 disabled:opacity-60 dark:border-white/15 dark:text-slate-300"
            >
              <RefreshCw className="h-3 w-3" /> Read again
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-full border border-rose-300 px-3 py-1 text-xs font-bold text-rose-600 disabled:opacity-60 dark:border-rose-400/40 dark:text-rose-400"
          >
            <Trash2 className="h-3 w-3" /> Remove
          </button>
        </div>
      )}
    </li>
  );
}

function EditForm({
  doc,
  busy,
  onCancel,
  onSave,
}: {
  doc: LandDocument;
  busy: boolean;
  onCancel: () => void;
  onSave: (edit: Parameters<typeof updateLandDoc>[3]) => void;
}) {
  const f = doc.fields;
  const [ownerName, setOwnerName] = useState(f.ownerName ?? "");
  const [dagNumber, setDagNumber] = useState(f.dagNumber ?? "");
  const [khatianNumber, setKhatianNumber] = useState(f.khatianNumber ?? "");
  const [mouza, setMouza] = useState(f.mouza ?? "");
  const [areaValue, setAreaValue] = useState(f.areaValue?.toString() ?? "");
  const [areaUnit, setAreaUnit] = useState<LandAreaUnit | "">(f.areaUnit ?? "");
  const [taxPaidThrough, setTaxPaidThrough] = useState(f.taxPaidThrough ?? "");

  const area = Number(areaValue);
  const hasArea = areaValue.trim() !== "" && area > 0 && areaUnit !== "";

  return (
    <li className="rounded-xl border border-amber-400/60 bg-white/70 p-4 dark:bg-white/5">
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            ownerName,
            dagNumber,
            khatianNumber,
            mouza,
            areaValue: hasArea ? area : null,
            areaUnit: hasArea ? (areaUnit as LandAreaUnit) : null,
            taxPaidThrough: taxPaidThrough || null,
          });
        }}
      >
        <label className="text-xs font-semibold text-stone-600 dark:text-slate-400">
          Owner (in English letters)
          <input
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-semibold text-stone-600 dark:text-slate-400">
          Dag number
          <input
            value={dagNumber}
            onChange={(e) => setDagNumber(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-semibold text-stone-600 dark:text-slate-400">
          Khatian number
          <input
            value={khatianNumber}
            onChange={(e) => setKhatianNumber(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-semibold text-stone-600 dark:text-slate-400">
          Mouza
          <input value={mouza} onChange={(e) => setMouza(e.target.value)} className={inputClass} />
        </label>
        <label className="text-xs font-semibold text-stone-600 dark:text-slate-400">
          Area
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              step="any"
              value={areaValue}
              onChange={(e) => setAreaValue(e.target.value)}
              className={inputClass}
            />
            <select
              value={areaUnit}
              onChange={(e) => setAreaUnit(e.target.value as LandAreaUnit | "")}
              className={inputClass}
              aria-label="Unit"
            >
              <option value="">Unit</option>
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u.toLowerCase()}
                </option>
              ))}
            </select>
          </div>
        </label>
        {doc.kind === LandDocKind.TAX_RECEIPT && (
          <label className="text-xs font-semibold text-stone-600 dark:text-slate-400">
            Tax paid up to
            <input
              type="date"
              value={taxPaidThrough}
              onChange={(e) => setTaxPaidThrough(e.target.value)}
              className={inputClass}
            />
          </label>
        )}
        <div className="flex gap-2 sm:col-span-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-full btn-primary px-5 py-2 text-sm disabled:opacity-60"
          >
            Save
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
    </li>
  );
}
