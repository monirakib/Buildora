"use client";

import { useCallback, useEffect, useState } from "react";
import type { MonitoringReport, SlowEntry } from "@buildora/shared";
import { getMonitoring } from "@/lib/apiAdmin";
import { LoadError } from "@/components/ui/LoadError";
import { timeAgo } from "./format";

/** One list of slow things, newest first. */
function SlowList({ title, entries }: { title: string; entries: SlowEntry[] }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-xs font-bold text-stone-500 dark:text-stone-400">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">Nothing slow so far.</p>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {entries.slice(0, 8).map((entry, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 font-mono break-all">{entry.what}</span>
              <span className="shrink-0 text-stone-500 dark:text-stone-400">
                <b>{entry.ms} ms</b> · {timeAgo(entry.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How the API itself is doing since it last started. */
export function PerformanceCard({ token }: { token: string }) {
  const [report, setReport] = useState<MonitoringReport | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    getMonitoring(token)
      .then(setReport)
      .catch(() => setFailed(true));
  }, [token]);

  useEffect(load, [load]);

  return (
    <section className="rounded-2xl border border-stone-200/80 bg-white/70 p-5 backdrop-blur-xl dark:border-white/10 dark:bg-white/6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-extrabold tracking-tight">Server performance</h2>
        <button type="button" onClick={load} className="text-xs font-bold text-amber-600">
          Refresh
        </button>
      </div>

      {failed && <LoadError message="Couldn't load the performance report." onRetry={load} />}

      {report && !failed && (
        <>
          <p className="mb-4 text-sm">
            Since the server started ({timeAgo(report.since)}). Requests: {report.totals.requests} ·
            Server errors: {report.totals.serverErrors} · Slow requests:{" "}
            {report.totals.slowRequests} · Slow queries: {report.totals.slowQueries}
          </p>
          <div className="grid gap-5 lg:grid-cols-2">
            <SlowList
              title={`Requests over ${report.slowRequestMs} ms`}
              entries={report.slowRequests}
            />
            <SlowList
              title={`Database queries over ${report.slowQueryMs} ms`}
              entries={report.slowQueries}
            />
          </div>
        </>
      )}
    </section>
  );
}
