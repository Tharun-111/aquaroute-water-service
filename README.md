# AquaRoute · Water service operations workshop

**A full-stack MERN demonstration of community water-service repair coordination.**

A service desk can receive multiple reports of the same supply failure and struggle to identify which work orders need attention first. AquaRoute turns structured sample reports into a repair queue with transparent scoring, group-by-service-point deduplication, explicit repair-state transitions and an auditable work history.

The demo uses fictional locations, crews and household estimates exclusively. It is not connected to a utility, dispatch system, emergency service or real residents. Alignment with [UN SDG 6](https://sdgs.un.org/goals/goal6) is conceptual; no water saved or real service outcomes have been measured.

**Live fictional workshop:** [tharun-aquaroute.onrender.com](https://tharun-aquaroute.onrender.com/) (free hosting, memory mode).

## Features

- Submit bounded, structured sample reports (site, category and household estimate).
- Merge repeated reports of the same site/category into an existing open work order. Retain the maximum household estimate, not a sum.
- Idempotency keys prevent a successful report retry from increasing counts.
- Prioritize with an inspectable heuristic: category urgency (10–30), ceil(households/5) capped at 40, one point per elapsed half-hour capped at 25, repeated reports capped at 5; final score capped at 100. Resolved work orders score 0. This is a classroom/workshop heuristic, **not** official emergency triage.
- Enforce Reported → Assigned → In progress → Resolved → Reopened → Assigned. Assignment requires a sample crew. Stale status updates return 409 instead of overwriting newer decisions.
- Filter by zone/status, inspect incident audit history and view aggregate counts. Household estimates may overlap across incidents and are not unique households.
- Every browser tab gets an independent one-hour workshop session using a 256-bit random bearer token; only its SHA-256 digest is retained server-side.
- MongoDB storage implements expiration and optimistic concurrency; public demo can use in-memory storage with no external account.

## Architecture

```mermaid
flowchart LR
  UI[React dashboard] -->|JSON REST + workshop token| API[Express server]
  API --> D[Domain rules / validation / priority]
  D --> S[Store interface]
  S --> M[MongoDB TTL + optimistic concurrency]
  S --> F[In-memory isolated workshop]
```

**Stack:** React, Vite, Node.js, Express, MongoDB official driver. Express serves the production React build, keeping the API and frontend same-origin.

## Run locally

Node.js 22–24 and npm are required.

```bash
npm ci
npm run build
npm test
npm start
```

Open http://localhost:3000. For frontend development use `npm run dev` in a second terminal while the API runs on port 3000.

### MongoDB persistence (optional, local)

```bash
docker compose up -d mongo
MONGODB_URI=mongodb://localhost:27017 npm start
# Use a disposable local database for the optional integration test:
TEST_MONGODB_URI=mongodb://localhost:27017 npm test
```

The local Compose file binds only to loopback and is **not a production database configuration**. With no URI, the server defaults to an isolated temporary memory store. With a URI, the server fails on connection error rather than silently dropping persistence. Session data expires after an hour by design; Mongo TTL deletion may occur shortly after logical expiry. Never enter real data or set a real URI in public source.

## API

| Method | Route | Behavior |
|---|---|---|
| GET | /health | Health and storage mode |
| GET | /api/config | Fictional service points, types, crews, transitions |
| POST | /api/workshop | Create isolated session and return bearer token |
| GET | /api/dashboard | Current queue, metrics and evidence history |
| POST | /api/reports | Create or merge; requires site/type/households/requestId |
| PATCH | /api/incidents/:id | Explicit expectedStatus and next status; crew on assignment |
| POST | /api/reset | Reset only current workshop |

Except health, config and workshop creation, set header `X-Workshop-Token` from the current workshop. Do not put the token into a URL or commit it. API errors are bounded and generic; free text is not persisted. The app limits request bodies to 8 KiB, requests per workshop to 200, and new workshops by IP in memory.

## Testing and limitations

Node's test runner exercises the domain rules, duplicate and replay handling, transition guards, priority scores, HTTP endpoints using an ephemeral local server, session isolation/reset, built asset serving, and Mongo optimistic-concurrency adapter contract using a fake collection. A separate test is enabled by `TEST_MONGODB_URI` to exercise the actual database; it creates and drops a dedicated disposable test database. Verified locally: **15 passing tests, zero failures, one skipped live-Mongo test**; production React build passed. The automated browser smoke script is included, but the local browser binary was missing and the browser download returned HTTP 403, so that script and mobile viewport behavior were not verified here. The deployed desktop UI was verified interactively: merged an active report (124 to 250 estimated households and one to two reports), assigned a crew, moved through in-progress and resolved states, verified the audit timeline and resolved filter, and reset the session back to four fictional incidents. The public `/health` endpoint returned HTTP 200. A fake collection test is **not** real database integration evidence.

This demonstration intentionally avoids real citizen reports, exact location details, personal data, logins, live crews, notifications, payments and automated real-world action. A production pilot would require a reviewed scoring policy, calibrated prioritization, independent access roles, persistent audit, shared rate limiting, monitored database backups, accessibility review, and explicit approval from utility stakeholders. Public memory mode resets on server restart/free-host cold start. Hosts may need several seconds to wake.

### Browser smoke (optional)

```bash
npx playwright install chromium --only-shell
mkdir -p test-results
node scripts/ui-smoke.mjs
```

This exercises the rendered React application and captures desktop/mobile screenshots. Set CHROMIUM_PATH only if a compatible installed browser is available.

## Deployment

A single gratis web service can use `npm ci && npm run build` as build command, `npm start` as start command, and `/health` as the health endpoint. Start with no Mongo URI for a bounded, fictional workshop. No external MongoDB account or paid service is needed for this mode.

## Repository layout

```
server/domain.js         structured domain policy and workflow
server/store.js          memory/Mongo adapters and optimistic concurrency
server/app.js            Express routes and defensive request handling
server/index.js          startup/shutdown
src/main.jsx             React workshop interface
src/style.css            responsive dashboard styling
test/                    unit, API, adapter and optional live Mongo tests
```

### Concurrent repair decisions

Status changes now require both the displayed status and the incident revision returned by the dashboard. A report merge, transition or workshop reset changes the revision, preventing stale decisions even when the visible status is unchanged. A conflict returns HTTP 409; the React client refreshes before the operator can retry. Existing session documents without a revision derive a stable snapshot token until the next mutation. The fictional workshop caps each incident history at 256 entries and refuses further mutations until a reset instead of silently discarding audit events. These controls protect the teaching workflow, not real utility operations.
