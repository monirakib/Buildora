import type { RuleConfidence, RuleEvidence } from "@buildora/shared";

// How well the search matched, not a promise that the answer is right.
const matches: Record<RuleConfidence, { text: string; style: string }> = {
  HIGH: {
    text: "Strong match in the rule documents",
    style: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  },
  MEDIUM: {
    text: "Partial match in the rule documents",
    style: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  LOW: {
    text: "Weak match, check the source",
    style: "bg-orange-500/15 text-orange-800 dark:text-orange-300",
  },
  NONE: {
    text: "Not found in the rule documents",
    style: "bg-stone-500/15 text-stone-600 dark:text-slate-300",
  },
};

/** Under an assistant answer: the match strength, any disagreement, and the passages cited. */
export function RuleSources({ evidence }: { evidence: RuleEvidence }) {
  const match = matches[evidence.confidence];
  return (
    <div className="max-w-[85%] self-start text-xs">
      <span className={`inline-block rounded-full px-2.5 py-1 font-bold ${match.style}`}>
        {match.text}
      </span>

      {evidence.conflict && (
        <p className="mt-1.5 rounded-lg border border-rose-300/70 bg-rose-50 px-3 py-2 text-rose-800 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
          <b>Sources disagree.</b> {evidence.conflict}
        </p>
      )}

      {evidence.citations.map((c) => (
        <details key={c.number} className="mt-1.5 text-stone-600 dark:text-slate-300">
          <summary className="cursor-pointer font-semibold">
            [{c.number}] {c.documentTitle}, page {c.page}
            {c.effectiveDate && ` · from ${c.effectiveDate}`}
          </summary>
          <p className="mt-1 border-l-2 border-amber-400 pl-2">{c.excerpt}</p>
        </details>
      ))}
    </div>
  );
}
