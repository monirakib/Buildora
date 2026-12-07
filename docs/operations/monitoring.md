# Monitoring and slow-query reporting

Lightweight by design: no monitoring service, no agent, no bill. The API
writes **one JSON object per line** to stdout/stderr, which Render already
collects and lets you search, and keeps rolling statistics in memory that an
admin can read over HTTP.

## Log events

Every line has `ts`, `level` and `event`. The ones worth searching for:

| `event`                                                                               | Level        | When                                                                                                                                                                    |
| ------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `http_request`                                                                        | error        | Any request that ended 5xx (`method`, `route` pattern, `status`, `durationMs`, `userId`, `requestId`)                                                                   |
| `http_request_slow`                                                                   | warn         | A request slower than `SLOW_REQUEST_MS` (default 1500 ms)                                                                                                               |
| `slow_query`                                                                          | warn         | A MongoDB command slower than `SLOW_QUERY_MS` (default 500 ms): `collection`, `command`, the filter's **shape**, and the `requestId` of the HTTP request that issued it |
| `query_failed`                                                                        | error        | A MongoDB command failed (duplicate-key rejections are excluded — the idempotency and payment guards produce those on purpose)                                          |
| `unhandled_error`                                                                     | error        | An exception reached the error handler; includes the stack and the same `requestId` the user was shown as their reference                                               |
| `unhandled_rejection`                                                                 | error        | A promise nobody awaited rejected                                                                                                                                       |
| `payment_needs_refund`                                                                | error        | The gateway took money for something already paid — refund it in the SSLCommerz panel. Find these sessions with `needsRefund: true`                                     |
| `payment_validation_reused`, `payment_duplicate_blocked`, `payment_settlement_failed` | error / warn | Duplicate or failed settlements, for reconciliation                                                                                                                     |
| `idempotent_replay`, `idempotent_in_progress`                                         | info         | A retried order / bid / checkout answered from its first attempt                                                                                                        |
| `ai_tool_failed`                                                                      | warn         | An assistant database lookup threw                                                                                                                                      |

Set `LOG_ALL_REQUESTS=true` to log every request (off by default: polling
endpoints would push useful lines out of the free tier's short retention).

### Diagnosing a user's error report

Every response carries an `X-Request-Id` header, and a 500 returns it as
`error.reference`. Search the logs for that id: the `unhandled_error` line has
the stack, the `http_request` line the timing, and any `slow_query` lines the
database work that request did.

### What is never logged

Request bodies, query strings, concrete paths (routes are logged as patterns —
`/api/public/p/:token`, never the token), and query **values**: a slow query
is reported as `{ email: "<string>", status: { $in: "[2]" } }`, never the email.
As a backstop, `services/logger.ts` replaces the value of any key that looks
like a password, token, secret, cookie, API key, NID, OTP, card or bank field
with `[redacted]`, at any depth.

## Live statistics

`GET /api/health/metrics` (signed-in **admin** only) returns, since the
process started:

- per route: request count, 4xx and 5xx counts, slow count, p50 / p95 / p99
  and max latency (from the last 200 requests per route), worst first;
- MongoDB: total commands, failed, slow, and the 20 most recent slow ones.

They reset on restart; the logs are the history. `GET /api/health` (public)
still reports database connectivity, memory and uptime for Render's checks.

## Tuning

| Variable           | Default |                                                              |
| ------------------ | ------- | ------------------------------------------------------------ |
| `SLOW_QUERY_MS`    | 500     | Atlas shared tier is remote; lower it on a dedicated cluster |
| `SLOW_REQUEST_MS`  | 1500    |                                                              |
| `LOG_ALL_REQUESTS` | false   |                                                              |

When a `slow_query` repeats for the same collection and shape, check that an
index covers the filter (`pnpm --filter @buildora/api report:indexes`).
