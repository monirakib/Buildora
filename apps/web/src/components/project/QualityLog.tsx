"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, FlaskConical, XCircle } from "lucide-react";
import {
  MilestoneStatus,
  QUALITY_TEST_LABELS,
  QualityTestKind,
  dhakaDateKey,
  judgeQualityTest,
  type Milestone,
  type QualityTest,
} from "@buildora/shared";
import { listQualityTests, recordQualityTest, resolveQualityTest } from "@/lib/apiBuild";

const inputClass =
  "block w-full rounded-lg border border-stone-300/80 bg-white/70 px-2.5 py-1.5 text-sm text-stone-900 outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/5 dark:text-slate-100";

/** What each kind of test is read in. */
const UNIT: Record<QualityTestKind, string> = {
  [QualityTestKind.SLUMP]: "mm",
  [QualityTestKind.STRENGTH_7]: "MPa",
  [QualityTestKind.STRENGTH_28]: "MPa",
  [QualityTestKind.REBAR_COVER]: "mm",
};

/** "26, 27.5 25" -> [26, 27.5, 25]; anything that isn't a number is dropped. */
function parseReadings(text: string): number[] {
  return text
    .split(/[\s,;]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * The build's concrete and steel quality logbook. The engineer records slump,
 * strength and cover tests against a stage; a failed one holds that stage's
 * tranche until the engineer writes what was done about it.
 */
export function QualityLog({
  token,
  contractId,
  milestones,
  isEngineer,
  onChanged,
}: {
  token: string;
  contractId: string;
  milestones: Milestone[];
  isEngineer: boolean;
  /** Reloads the build, so a stage's hold shows or clears. */
  onChanged: () => void;
}) {
  const [tests, setTests] = useState<QualityTest[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listQualityTests(token, contractId)
      .then(setTests)
      .catch(() => setTests([]));
  }, [token, contractId]);

  if (!tests) return null;
  if (tests.length === 0 && !isEngineer) return null;

  function replace(test: QualityTest) {
    setTests((list) => [test, ...(list ?? []).filter((t) => t.id !== test.id)]);
    onChanged();
  }

  return (
    <div className="mt-5 rounded-xl border border-stone-200/80 bg-white/50 p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold">
          <FlaskConical className="h-4 w-4 text-amber-600" /> Quality logbook
        </p>
        {isEngineer && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-lg px-3 py-1 text-xs font-bold text-amber-800 hover:bg-amber-400/15 dark:text-amber-300"
          >
            Record a test
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
        Slump, cube or cylinder strength and rebar cover against the design. A failed test holds the
        stage&apos;s payment until the engineer notes what was done about it.
      </p>
      {error && <p className="mt-2 alert alert-danger">{error}</p>}

      {adding && (
        <RecordForm
          milestones={milestones}
          onCancel={() => setAdding(false)}
          onSubmit={async (input) => {
            setError(null);
            try {
              replace(await recordQualityTest(token, contractId, input));
              setAdding(false);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Couldn't record the test");
            }
          }}
        />
      )}

      <ul className="mt-3 space-y-2">
        {tests.map((t) => (
          <li
            key={t.id}
            className={`rounded-lg border px-3 py-2 text-sm ${t.blocking ? "border-rose-400/60 bg-rose-50 dark:bg-rose-400/10" : "border-stone-200/80 dark:border-white/10"}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-semibold">
                {t.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-600" />
                )}
                {QUALITY_TEST_LABELS[t.kind]} · {t.element}
              </p>
              <span className="text-xs text-stone-500 dark:text-slate-400">
                {t.milestoneTitle} · {t.testedOn}
              </span>
            </div>
            <p className="mt-1 text-xs">
              {t.reason}. Readings: {t.readings.join(", ")} {UNIT[t.kind]}
              {t.labName ? ` · ${t.labName}` : ""}
              {t.reportUrl && (
                <>
                  {" · "}
                  <a href={t.reportUrl} target="_blank" rel="noreferrer" className="underline">
                    report
                  </a>
                </>
              )}
            </p>
            {t.blocking && (
              <p className="mt-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                Holding the payment for &quot;{t.milestoneTitle}&quot; until the engineer adds a
                note.
              </p>
            )}
            {t.resolution && (
              <p className="mt-1 text-xs text-stone-600 dark:text-slate-400">
                <b>Resolved by {t.resolution.by.name}:</b> {t.resolution.note}
              </p>
            )}
            {t.blocking && isEngineer && (
              <ResolveForm
                onSubmit={async (note) => {
                  setError(null);
                  try {
                    replace(await resolveQualityTest(token, contractId, t.id, note));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Couldn't save the note");
                  }
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ResolveForm({ onSubmit }: { onSubmit: (note: string) => Promise<void> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onSubmit(note);
        setBusy(false);
      }}
      className="mt-2 flex flex-wrap gap-2"
    >
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="What was done: cores taken, member recast, accepted on a check…"
        className={`${inputClass} min-w-60 flex-1`}
      />
      <button
        type="submit"
        disabled={busy || note.trim().length < 10}
        className="rounded-lg btn-primary px-3 py-1.5 text-xs"
      >
        Add note
      </button>
    </form>
  );
}

function RecordForm({
  milestones,
  onSubmit,
  onCancel,
}: {
  milestones: Milestone[];
  onSubmit: (input: Parameters<typeof recordQualityTest>[2]) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({
    milestoneId:
      milestones.find((m) => m.status !== MilestoneStatus.RELEASED)?.id ?? milestones[0]?.id ?? "",
    kind: QualityTestKind.STRENGTH_28,
    element: "",
    testedOn: dhakaDateKey(new Date()),
    readings: "",
    designStrengthMpa: "25",
    slumpMinMm: "75",
    slumpMaxMm: "100",
    requiredCoverMm: "40",
    labName: "",
  });
  const [busy, setBusy] = useState(false);

  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
  const spec = {
    designStrengthMpa: num(form.designStrengthMpa),
    slumpMinMm: num(form.slumpMinMm),
    slumpMaxMm: num(form.slumpMaxMm),
    requiredCoverMm: num(form.requiredCoverMm),
  };
  const readings = parseReadings(form.readings);
  // The same rule the server applies, shown before saving.
  const preview = judgeQualityTest(form.kind, readings, spec);
  const strength =
    form.kind === QualityTestKind.STRENGTH_7 || form.kind === QualityTestKind.STRENGTH_28;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onSubmit({
          milestoneId: form.milestoneId,
          kind: form.kind,
          element: form.element,
          testedOn: form.testedOn,
          readings,
          ...(strength ? { designStrengthMpa: spec.designStrengthMpa } : {}),
          ...(form.kind === QualityTestKind.SLUMP
            ? { slumpMinMm: spec.slumpMinMm, slumpMaxMm: spec.slumpMaxMm }
            : {}),
          ...(form.kind === QualityTestKind.REBAR_COVER
            ? { requiredCoverMm: spec.requiredCoverMm }
            : {}),
          labName: form.labName.trim() || undefined,
        });
        setBusy(false);
      }}
      className="mt-3 space-y-2 rounded-lg border border-amber-400/40 p-3"
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <select
          value={form.milestoneId}
          onChange={(e) => setForm({ ...form, milestoneId: e.target.value })}
          className={inputClass}
          aria-label="Stage"
        >
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.order}. {m.title}
            </option>
          ))}
        </select>
        <select
          value={form.kind}
          onChange={(e) => setForm({ ...form, kind: e.target.value as QualityTestKind })}
          className={inputClass}
          aria-label="Test"
        >
          {Object.values(QualityTestKind).map((k) => (
            <option key={k} value={k}>
              {QUALITY_TEST_LABELS[k]}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={form.testedOn}
          max={dhakaDateKey(new Date())}
          onChange={(e) => setForm({ ...form, testedOn: e.target.value })}
          className={inputClass}
          aria-label="Test date"
        />
      </div>
      <input
        value={form.element}
        onChange={(e) => setForm({ ...form, element: e.target.value })}
        placeholder="Which part: e.g. First floor slab, grid A1-C4"
        required
        className={inputClass}
      />
      <div className="grid gap-2 sm:grid-cols-3">
        {strength && (
          <label className="text-xs">
            Design strength, MPa
            <input
              type="number"
              step="any"
              value={form.designStrengthMpa}
              onChange={(e) => setForm({ ...form, designStrengthMpa: e.target.value })}
              className={inputClass}
            />
          </label>
        )}
        {form.kind === QualityTestKind.SLUMP && (
          <>
            <label className="text-xs">
              Slump from, mm
              <input
                type="number"
                value={form.slumpMinMm}
                onChange={(e) => setForm({ ...form, slumpMinMm: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="text-xs">
              to, mm
              <input
                type="number"
                value={form.slumpMaxMm}
                onChange={(e) => setForm({ ...form, slumpMaxMm: e.target.value })}
                className={inputClass}
              />
            </label>
          </>
        )}
        {form.kind === QualityTestKind.REBAR_COVER && (
          <label className="text-xs">
            Required cover, mm
            <input
              type="number"
              value={form.requiredCoverMm}
              onChange={(e) => setForm({ ...form, requiredCoverMm: e.target.value })}
              className={inputClass}
            />
          </label>
        )}
        <label className="text-xs">
          Lab (optional)
          <input
            value={form.labName}
            onChange={(e) => setForm({ ...form, labName: e.target.value })}
            className={inputClass}
          />
        </label>
      </div>
      <label className="block text-xs">
        Readings in {UNIT[form.kind]}, separated by commas
        {strength ? " (one per specimen)" : ""}
        <input
          value={form.readings}
          onChange={(e) => setForm({ ...form, readings: e.target.value })}
          placeholder={strength ? "26.1, 27.4, 25.8" : "85"}
          className={inputClass}
        />
      </label>
      {preview && (
        <p
          className={`text-xs font-semibold ${preview.passed ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}
        >
          Will be recorded as {preview.passed ? "a pass" : "a fail"}: {preview.reason}.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || !preview || !form.element.trim()}
          className="rounded-lg btn-primary px-4 py-1.5 text-xs"
        >
          Record test
        </button>
        <button type="button" onClick={onCancel} className="btn-ghost px-3 py-1.5 text-xs">
          Cancel
        </button>
      </div>
    </form>
  );
}
