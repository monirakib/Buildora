"use client";

import { useState } from "react";

/** Adds a page to a list, skipping rows already shown (new items push others down). */
export function appendPage<T extends { id: string }>(shown: T[], more: T[]): T[] {
  return [...shown, ...more.filter((row) => !shown.some((s) => s.id === row.id))];
}

/** The button under a paged list. Renders nothing once there are no more pages. */
export function LoadMore({
  nextPage,
  onLoad,
}: {
  nextPage: number | null;
  onLoad: (page: number) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (nextPage === null) return null;

  async function load(page: number) {
    setBusy(true);
    setError(null);
    try {
      await onLoad(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load more");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 text-center">
      {error && <p className="mb-3 alert alert-danger">{error}</p>}
      <button
        type="button"
        onClick={() => void load(nextPage)}
        disabled={busy}
        className="btn-secondary px-6 py-2.5 text-sm"
      >
        {busy ? "Loading…" : "Load more"}
      </button>
    </div>
  );
}
