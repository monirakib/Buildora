# Buildora

The construction super-platform for Bangladesh — connecting land owners, architects,
structural engineers, contractors, and material suppliers in one trusted digital ecosystem.
Every professional verified, every payment protected, every permit tracked.

A land owner posts a brief, picks a verified architect, funds an escrow, watches the design
through revision rounds, appoints a structural engineer, tracks the RAJUK permit, runs a
sealed contractor tender, and releases construction money tranche by tranche against
engineer-signed inspections — all in one place.

## Stack

| Layer    | Technology                                     |
| -------- | ---------------------------------------------- |
| Web      | Next.js 16 (React 19), Tailwind CSS 4, Zustand |
| API      | Node.js, Express 5, TypeScript (ESM)           |
| Database | MongoDB (Mongoose ODM)                         |
| Auth     | JWT + database-backed sessions, bcrypt         |
| Realtime | Socket.IO (messaging, notifications, WebRTC)   |
| Shared   | `@buildora/shared` — types, enums, constants   |
| Monorepo | pnpm workspaces + Turborepo                    |
| CI       | GitHub Actions (typecheck, tests, build)       |

## Structure

```
buildora/
  apps/
    web/          Next.js frontend (App Router, src/app)
    api/          Express API (routes → controllers → models → services)
  packages/
    shared/       Shared TypeScript types, enums, constants
  infra/          docker-compose (MongoDB), deployment config
```

## Getting started

Prerequisites: Node.js ≥ 20 and pnpm ≥ 9.

```sh
pnpm install

# Environment
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# MongoDB — either:
#   a) MongoDB Atlas (no install): set MONGODB_URI in apps/api/.env
#   b) Local via Docker:           docker compose -f infra/docker-compose.yml up -d

# Seed the reference data the permit, bidding and estimator tools read
pnpm --filter @buildora/api seed:admin      # supervisor account
pnpm --filter @buildora/api seed:permits    # DAP zones, RAJUK fee rules, ECPS steps
pnpm --filter @buildora/api seed:build      # BOQ guide rates, inspection checklists
pnpm --filter @buildora/api seed:prices     # starter market prices for the cost estimator

# Run web (http://localhost:3000) + API (http://localhost:4000) together
pnpm dev
```

Every external key is optional — the API boots without them and the features that need a key
say so rather than failing. `apps/api/.env.example` documents each variable.

## Scripts

| Command          | Description                             |
| ---------------- | --------------------------------------- |
| `pnpm dev`       | Run all apps in dev mode (Turborepo)    |
| `pnpm build`     | Production build of all packages        |
| `pnpm typecheck` | TypeScript checks across the workspace  |
| `pnpm test`      | Unit and API integration tests (Vitest) |
| `pnpm format`    | Prettier over the whole repo            |

The test suite covers the pure logic that fails silently rather than loudly —
the repricing sanity band and unit-alias table, the retrieval similarity
threshold, the weekly price-sheet CSV parser (quoted commas, Excel's BOM, CRLF),
OpenRouteService's longitude-first coordinate order, the Open-Meteo
forecast/archive cutoff, the meeting-slot rules, and the notification-preference
read.

The integration tests in `apps/api/src/test` run the real API against a
temporary MongoDB on your machine: one user can't reach another's records, a
payment notification can't be replayed, and the NID reader only fetches your own
uploads. The first run downloads MongoDB once (about 800 MB on Windows). Atlas
is never touched.

### Browser tests and the demo

```bash
pnpm --filter ./apps/web e2e                          # run everything
pnpm --filter ./apps/web e2e demo-journeys --headed   # watch the demo journeys
```

Needs Google Chrome; nothing has to be running first. It starts its own copy of
the app (web on 3100, API on 4100) with a temporary database and demo accounts
(`apps/api/src/test/demo-server.ts`), so every run starts from the same data.
It leaves a build in `apps/web/.next` pointing at port 4100, so run `pnpm build`
again before `pnpm start`.

## Rule documents

The assistant can answer from rule documents that an admin uploads at
`/admin/rulebook` (PDF or text, up to 10 MB). A signed-in user's answer shows the
document and page behind each fact, how close the match was, and a warning when
two documents disagree. The text is sent to Google to be indexed, so upload
public documents only. A scanned PDF has no text to read and is refused.

To measure how well it answers:

```bash
pnpm --filter @buildora/api eval:rulebook             # made-up sample rules
pnpm --filter @buildora/api eval:rulebook --answers   # also writes the answers (about 6 minutes)
```

For your own documents, put them in a folder with an `eval.json` like
[`apps/api/eval/sample/eval.json`](apps/api/eval/sample/eval.json) and pass the
folder's path. It uses a temporary database, never the real one.

## In the design studio

- **Live cost.** The status bar shows the build cost range and compares it with
  the owner's budget. It updates a few seconds after the drawing changes.
- **Furnish empty rooms** (✦ AI tab, architect only). The AI chooses furniture
  for each empty room and the studio places it, keeping doorways clear. Rooms
  that already have furniture are left alone, and Undo takes it back. If no AI
  model answers, standard furniture sets are used.

## Deployment

Two services, both on Render's free tier.

| Part       | Service        | Config                                           |
| ---------- | -------------- | ------------------------------------------------ |
| `apps/api` | `buildora-api` | [`render.yaml`](render.yaml) — Blueprint         |
| `apps/web` | `buildora-web` | Render dashboard (not recorded in `render.yaml`) |

The API is not serverless on purpose: it holds Socket.IO connections for
messaging, notifications and call signalling, which a per-request runtime would
drop between requests.

The web app runs as a Render **Web Service** (Node runtime) on the same
repository. Set it up with the repo root as its root directory and these commands:

```
build:  pnpm install --frozen-lockfile && pnpm --filter @buildora/web... build
start:  pnpm --filter @buildora/web start
```

Leave `corepack enable` out of the build command (and the API's): Render's build
image already provides pnpm on a read-only path, so `corepack enable` fails there
with `EROFS: read-only file system, unlink '/usr/bin/pnpm'` before anything is
installed.

Set `NEXT_PUBLIC_API_URL` to the API service's URL and `NEXT_PUBLIC_SITE_URL`
to the site's own origin (link previews and the sitemap are read by crawlers on
other machines, so a relative URL is no use to them). Both are read when the app
is **built**, so changing either needs a redeploy, not just a restart. In the
API's settings, `CORS_ORIGIN` and `WEB_BASE_URL` must be that same web origin.

On Render's free tier the instance spins down after about fifteen minutes of no
traffic, so the API's in-process weekly cron for the price refresh will almost
never fire. Set `PRICE_REFRESH_CRON=false` and let
[`.github/workflows/price-refresh.yml`](.github/workflows/price-refresh.yml)
drive it instead: it runs on GitHub's schedule whether or not anything is awake,
and the request is also what wakes the instance. It needs an `API_BASE_URL`
repository variable and a `PRICE_REFRESH_SECRET` repository secret matching the
API's.

`GET /api/health` reports the database connection, uptime, resident memory, the
embedding model's state and when prices last refreshed — the four things that
are otherwise invisible from outside the process.

### Monitoring

Requests slower than 1.5 s and database queries slower than 300 ms are printed
as `[slow]` lines in the server log and listed on the admin overview
(`SLOW_REQUEST_MS` and `SLOW_QUERY_MS` change the limits). Only route patterns
and field names are recorded, and the numbers reset when the API restarts.

To be told when the site is down, point an uptime monitor at `/api/health` and
alert unless the reply contains `"database":"connected"`. The status code alone
is not enough: it stays 200 without a database, so that Render doesn't restart a
running server.

### Backups

`pnpm --filter @buildora/api backup` copies the database to
`apps/api/backups/`. How to restore it, which keys to keep, and the recovery
targets are in [docs/backup-and-restore.md](docs/backup-and-restore.md).

## Modules

The nine modules from the product plan, plus the accounts and verification layer underneath
them. All data is real — read and written to MongoDB; nothing is mocked.

| Module                     | What it does                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Accounts & roles**       | Six actors, JWT + DB sessions, device list, admin console with live analytics                                                                                                                                                                                                                                                                                                                 |
| **Verification**           | A staged wizard per role — land owner (identity + registered address), architect (IAB), engineer (IEB + seal), contractor and supplier (trade licence, TIN/BIN) — with automated NID and credential pre-screens, one NID per account, and a supervisor review queue. Unverified accounts can browse everything but can't act; land owners can still order from the marketplace                |
| **Design Studio**          | Briefs, architect proposals, concept fee, design contract, revision rounds, and a full-screen 3D design studio — floor plans, furniture and 693 CC0 model kits — that mirrors every save into the BOQ and permit pipeline                                                                                                                                                                     |
| **Cost Estimator**         | AI cost ladder for a brief, sharpened by a RAG pipeline over admin-approved market prices — local embeddings match each BOQ line to the closest live listing. Prices come from marketplace medians, two manufacturer scrapers, and an admin-maintained weekly sheet (download/edit/upload as CSV, or edit items directly) — every change is append-only, so an old estimate stays explainable |
| **Finance & Escrow**       | Escrow deposits, staged releases, platform commission, full payment ledger per contract                                                                                                                                                                                                                                                                                                       |
| **Permit Module**          | DAP zone checker, RAJUK fee calculator, ECPS step tracker, and a permit-application tracker with a per-type document checklist — all admin-editable, none hardcoded                                                                                                                                                                                                                           |
| **Bidding System**         | BOQ tender builder, **sealed** contractor bids, side-by-side comparison, award                                                                                                                                                                                                                                                                                                                |
| **Inspection & Reports**   | Milestone schedule, engineer-signed inspections with geotagged photo proof, escrow tranche release, and a structural engineer's console (`/engineer`) that gathers every stage awaiting their signature and every drawing set they owe across all projects into one queue                                                                                                                     |
| **Site Diary**             | Daily log with labour, materials and equipment, stamped with the weather over the plot                                                                                                                                                                                                                                                                                                        |
| **Marketplace**            | Supplier product listings, a DB-backed cart (one order per line at checkout), gateway checkout, road-distance delivery ETA to the build site                                                                                                                                                                                                                                                  |
| **Professional Directory** | Public architect, engineer and contractor directories — portfolios, ratings and reviews, filterable by division/district, feeding straight into Inquiries                                                                                                                                                                                                                                     |
| **Comms Hub**              | Per-project messaging, 1:1 voice and video calls (WebRTC), notification bell, admin broadcasts                                                                                                                                                                                                                                                                                                |
| **Project Hub**            | One tabbed view per project — Overview, Architect, Engineer, RAJUK, Contractor, Site diary, Documents — with a progress bar computed from real completed gates                                                                                                                                                                                                                                |
| **Dashboard**              | Role-aware landing page — stats, attention items and upcoming events aggregated live from each actor's own projects, bids, proposals, meetings and disputes, not cached or mocked                                                                                                                                                                                                             |

## External integrations

| Service                 | Used for                                      | Key needed |
| ----------------------- | --------------------------------------------- | ---------- |
| Cloudinary              | Image, document and 3D model uploads          | yes        |
| SSLCommerz              | Payment gateway (sandbox)                     | yes        |
| Resend / SMTP           | Email: confirmations, resets, notices         | yes        |
| Web Push (VAPID)        | Browser notifications                         | yes        |
| Google Gemini           | NID card OCR, rule search, assistant fallback | yes        |
| Groq                    | In-app assistant, site diary digest (primary) | yes        |
| OpenRouteService        | Delivery ETA and road route to the build site | yes        |
| Open-Meteo              | Site diary weather and rain-day tally         | no         |
| OpenStreetMap/Nominatim | Plot map picker, geocoding (via Leaflet)      | no         |
| IAB public directory    | Architect membership lookup                   | no         |

Cost-estimate retrieval runs on a local embedding model (`Xenova/all-MiniLM-L6-v2`, via
`@huggingface/transformers`) — no network call and no key, but the first run downloads and
caches the model.

Meeting invites are generated as Google Calendar / Outlook links and `.ics` downloads on the
client, so the calendar feature needs no API key or OAuth consent.

## A note on verification

The automated checks are **pre-screening, not verification**. Bangladesh publishes no free
lookup for an NID (the Election Commission's Porichoy gateway is fee-based and
corporate-gated), a BIN or TIN, an IEB membership, or a trade licence. What the platform does
is check formats, expiry dates, duplicate claims across accounts, and — for architects only —
the public IAB directory. A human supervisor is the gate on every badge, and no screen output
is ever presented as government verification.

## Course context

Built for CSE471 (Software Engineering). MongoDB is used deliberately in place of the
PostgreSQL/Prisma stack named in the original product plan; where the plan and the code
disagree, the code is current.
