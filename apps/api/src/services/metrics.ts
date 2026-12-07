import { AsyncLocalStorage } from "node:async_hooks";

/**
 * In-process request and query statistics.
 *
 * Small on purpose. The API runs as one free Render instance, so "the metrics"
 * are this process's metrics, and keeping them in memory costs nothing and
 * needs no service. A restart resets them, which is the honest trade: these
 * answer "what is slow or failing right now", and a log line (see
 * services/logger.ts) is what survives for "what happened last Tuesday".
 *
 * Read through GET /api/health/metrics, which only a signed-in admin may call.
 */

/** Durations kept per route for the percentiles. A ring, so memory is fixed. */
const SAMPLE_SIZE = 200;

interface RouteStats {
  count: number;
  /** 4xx — the caller's mistake, counted so a broken client stands out. */
  clientErrors: number;
  /** 5xx — ours. */
  serverErrors: number;
  slow: number;
  maxMs: number;
  samples: number[];
  next: number;
}

const routes = new Map<string, RouteStats>();

const queries = {
  total: 0,
  slow: 0,
  failed: 0,
  /** The most recent slow commands, newest last, for a glance without the logs. */
  recentSlow: [] as {
    at: string;
    collection: string;
    command: string;
    durationMs: number;
    requestId?: string;
  }[],
};

const startedAt = new Date();

/**
 * Who is asking, for the length of one HTTP request.
 *
 * The slow-query hook fires deep inside the MongoDB driver, with no access to
 * `req`. AsyncLocalStorage carries the request id down the async chain so a
 * slow query can be tied back to the request that issued it.
 */
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

/** Route keys are patterns ("/api/projects/:id"), so the map stays bounded. */
export function recordRequest(route: string, status: number, durationMs: number, slow: boolean) {
  let stats = routes.get(route);
  if (!stats) {
    stats = {
      count: 0,
      clientErrors: 0,
      serverErrors: 0,
      slow: 0,
      maxMs: 0,
      samples: [],
      next: 0,
    };
    routes.set(route, stats);
  }
  stats.count += 1;
  if (status >= 500) stats.serverErrors += 1;
  else if (status >= 400) stats.clientErrors += 1;
  if (slow) stats.slow += 1;
  stats.maxMs = Math.max(stats.maxMs, durationMs);
  if (stats.samples.length < SAMPLE_SIZE) stats.samples.push(durationMs);
  else stats.samples[stats.next] = durationMs;
  stats.next = (stats.next + 1) % SAMPLE_SIZE;
}

export function recordQuery(outcome: "ok" | "failed", slowEntry?: (typeof queries.recentSlow)[0]) {
  queries.total += 1;
  if (outcome === "failed") queries.failed += 1;
  if (slowEntry) {
    queries.slow += 1;
    queries.recentSlow.push(slowEntry);
    if (queries.recentSlow.length > 20) queries.recentSlow.shift();
  }
}

/** Nearest-rank percentile of an unsorted list. Exported for tests. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[rank]!;
}

export function metricsSnapshot() {
  const routeRows = [...routes.entries()]
    .map(([route, s]) => ({
      route,
      count: s.count,
      clientErrors: s.clientErrors,
      serverErrors: s.serverErrors,
      slow: s.slow,
      p50Ms: percentile(s.samples, 50),
      p95Ms: percentile(s.samples, 95),
      p99Ms: percentile(s.samples, 99),
      maxMs: s.maxMs,
    }))
    // Worst first: server errors, then the slowest tail.
    .sort((a, b) => b.serverErrors - a.serverErrors || b.p95Ms - a.p95Ms);

  return {
    since: startedAt.toISOString(),
    routes: routeRows,
    queries: { ...queries, recentSlow: [...queries.recentSlow] },
  };
}

/** Test helper: forget everything. */
export function resetMetrics() {
  routes.clear();
  queries.total = 0;
  queries.slow = 0;
  queries.failed = 0;
  queries.recentSlow = [];
}
