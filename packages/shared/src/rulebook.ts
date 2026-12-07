/** Building rule documents an admin uploads, and how the assistant cites them. */

/** One uploaded document, as the admin screen lists it. */
export interface RuleDocumentSummary {
  id: string;
  title: string;
  authority?: string;
  /** yyyy-mm-dd, when the rules took effect. Shown so a newer rule can be told apart. */
  effectiveDate?: string;
  pageCount: number;
  passageCount: number;
  createdAt: string;
}

/** How closely the best passage matched the question. */
export type RuleConfidence = "HIGH" | "MEDIUM" | "LOW" | "NONE";

/** One passage an answer rests on, numbered the way the answer cites it: [1]. */
export interface RuleCitation {
  number: number;
  documentTitle: string;
  page: number;
  effectiveDate?: string;
  excerpt: string;
}

export interface RuleEvidence {
  confidence: RuleConfidence;
  citations: RuleCitation[];
  /** Present when the passages disagree, saying how. */
  conflict?: string;
}
