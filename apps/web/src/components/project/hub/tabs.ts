import type { PhaseKey } from "./phases";

/** Every tab the hub can show. The four phase keys plus three cross-cutting ones. */
export type TabKey = "overview" | PhaseKey | "diary" | "documents";

// The tab names are in the dictionary as `tab.<key>` (lib/i18n/messages.ts).

/** Journey order — the order tabs are rendered in. */
export const TAB_ORDER: TabKey[] = [
  "overview",
  "architect",
  "engineer",
  "rajuk",
  "contractor",
  "diary",
  "documents",
];

/** Narrows an arbitrary `?tab=` value to a real tab, or undefined. */
export function parseTab(raw: string | null): TabKey | undefined {
  return TAB_ORDER.find((t) => t === raw);
}
