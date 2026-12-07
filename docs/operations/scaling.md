# Scaling: when Buildora needs shared infrastructure, and when it doesn't

**Decision (December 2026): no distributed infrastructure is added.** No Redis,
no Socket.IO adapter, no external worker, no shared cache. The API runs as a
single process, and every piece of process-local state below is correct for a
single process. This document records why, what would change that, and what to
do when it does — so the work is planned, not discovered during an outage.

## The deployment it was reviewed against

|                |                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| API            | One Render web service, `plan: free`, no `numInstances` (`render.yaml`) — exactly one process                                 |
| Web            | Vercel (stateless; holds no server state that matters here)                                                                   |
| Database       | MongoDB Atlas, shared tier; the one store every request already shares                                                        |
| Scheduled work | GitHub Actions (`.github/workflows/price-refresh.yml`); the in-process cron is off in production (`PRICE_REFRESH_CRON=false`) |

A free Render instance also **sleeps when idle and restarts on deploy**, so
process memory is lost regularly already. Everything below was checked for
whether _that_ loses anything important — it doesn't — and separately for
whether a _second instance_ would break it.

## Process-local state, component by component

| Component                        | Where                                                                                     | What it holds                                                      | Correct on 1 instance? | Breaks on 2+ instances?                                                                                             | Loss on restart                                               |
| -------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Socket.IO user rooms             | `realtime/push.ts`, `realtime/signaling.ts`                                               | Which sockets belong to which user; `emitToUser` sends to the room | Yes                    | **Yes** — a push from instance A never reaches a user connected to B                                                | None: clients reconnect and rejoin                            |
| Live presence                    | `isUserOnline` (computed from live sockets)                                               | "Online now" dots                                                  | Yes                    | **Yes** — shows offline if connected elsewhere                                                                      | None (`lastSeenAt` is in MongoDB)                             |
| Active calls                     | `activeCalls` map in `signaling.ts`                                                       | Who is ringing/talking to whom; relays WebRTC offers/answers/ICE   | Yes                    | **Yes** — caller and callee on different instances can't be relayed                                                 | Calls in progress drop (they would anyway: the socket closes) |
| Rate limiters                    | `middleware/rateLimit.ts` (`Map`), incl. login, signup, AI per-minute and AI daily budget | Hit counts per IP/user                                             | Yes                    | Weakened — each instance counts separately, so limits become N× looser                                              | Counts reset (a limit is briefly forgiven)                    |
| AI guard strikes                 | `services/aiGuard.ts` (`Map`)                                                             | Cool-off after repeated misuse                                     | Yes                    | Weakened, as above                                                                                                  | Strikes forgotten                                             |
| Metrics                          | `services/metrics.ts`                                                                     | Request timings, slow-query counts                                 | Yes                    | Each instance reports only itself                                                                                   | Reset (logs keep the history)                                 |
| JWT signing keys                 | `services/jwt.ts`                                                                         | Parsed from env at boot                                            | Yes                    | No — every instance reads the same env                                                                              | None                                                          |
| Price refresh                    | `services/priceCron.ts`, `PriceRefreshRun` in MongoDB                                     | Weekly job                                                         | Yes (and off in prod)  | No — triggered externally; runs are recorded in MongoDB                                                             | None                                                          |
| Idempotency keys, payment claims | MongoDB (`IdempotencyKey`, `PaymentClaim`)                                                | Duplicate-submission guards                                        | Yes                    | **No — already shared**: they were put in MongoDB, not memory, precisely so they hold across instances and restarts | None                                                          |

Everything that protects money or data integrity is already in MongoDB. What
is process-local is either real-time plumbing (sockets, calls, presence) or a
soft limit whose only failure mode is being more lenient for a while.

## Why not add Redis now

- **There is no second instance to share with.** A Socket.IO Redis adapter on
  one process does nothing except add a network hop, a failure point and a
  bill. The free tier also gives no managed Redis.
- **Restarts lose nothing that matters.** Verified above: rooms and presence
  rebuild on reconnect, limiters only forgive, money guards are in MongoDB.
- **The real bottleneck is elsewhere.** The audit's capacity concern on this
  instance is the 512 MB memory ceiling (argon2 hashing and the embedding model
  share it), not shared state. A second instance would not fix that; a larger
  instance or moving the embedding job out of the API would.

## Triggers — any one of these means it's time

1. **Running more than one API instance** (Render `numInstances > 1`,
   autoscaling, or a blue-green deploy that overlaps two processes for long
   enough to matter). This is the main one: real-time features break
   immediately.
2. **Sustained traffic that one instance can't serve**: p95 latency from
   `GET /api/health/metrics` climbing on ordinary routes while MongoDB's slow
   query log stays quiet, or CPU pinned on the instance.
3. **Abuse that defeats per-instance limits**: login or AI-budget limits being
   exceeded in aggregate across instances.
4. **Background work that outgrows a request**: a job that needs to run longer
   than a request timeout or survive restarts (e.g. if price refresh, PDF
   generation or document embedding move in-process).

## The plan when a trigger fires (in order)

1. **Sticky sessions first.** Socket.IO's long-polling fallback needs every
   request of one connection to reach the same instance. Enable session
   affinity at the load balancer (or force `transports: ["websocket"]` on the
   client).
2. **Socket.IO Redis adapter** (`@socket.io/redis-adapter`) so `emitToUser`,
   rooms and presence span instances. `emitToUser`/`userRoom` in
   `realtime/push.ts` are already the single choke point; nothing else changes.
3. **Move `activeCalls` to Redis** (a hash keyed by call id with a TTL),
   replacing the `Map` in `signaling.ts`.
4. **Back the rate limiters with Redis** (`INCR` + `PEXPIRE` per key) behind
   the existing `rateLimit()` signature, so routes don't change. Same for AI
   guard strikes.
5. **Metrics**: either aggregate in Redis, or keep per-instance and read them
   from each instance's logs — the JSON log lines already carry everything.
6. **Workers**: run long jobs as a separate Render background worker reading a
   MongoDB-backed queue (the `PriceRefreshRun` pattern already records state
   there) before reaching for a dedicated queue service.

Do **not** split the API into microservices as part of this. None of the
triggers above is solved by it.
