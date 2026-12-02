# Seatlock — High-concurrency ticket booking

A full-stack SDE portfolio project demonstrating transactional seat inventory, reservation expiry, idempotent payments and one-time QR admission. **Local demo only: no real payments are collected.**

## Quick start (recommended)

Prerequisites: Docker Desktop / Docker Engine with Compose v2, an internet connection for the first build, and ports 3000, 5432 and 6379 free.

```bash
docker compose up --build
```

Open http://localhost:3000 after the web service becomes healthy. The initializer creates the schema and sample events; the worker releases expired reservations. To stop: `docker compose down`. To wipe all demo data: `docker compose down -v` (destructive).

| Role | Email | Password |
|---|---|---|
| Customer | demo@seatlock.test | DemoPass123! |
| Admin | admin@seatlock.test | DemoPass123! |

These are public demo credentials. Never deploy with them. Compose binds services to localhost and is intended for development only.

### Run without Docker (requires Node 22.13+, PostgreSQL 16 and Redis 7)

Create a PostgreSQL user/database matching the connection string or edit `.env`. Start Redis locally. Then:

```bash
cp .env.example .env
npm install
set -a; source .env; set +a
npm run db:init
npm run dev
```

In a second shell, export the same variables and run `npm run worker`. Redis is optional for booking correctness. When unavailable, rate limiting is fail-open and the database worker still sweeps expired holds. Use `npm run build && npm start` for the production-mode Next server (not a production deployment).

## Demo walkthrough

1. Register two customers (or sign in as the seeded customer and use a private browser window for the second). Open the same event and seat in both windows.
2. Reserve the seat in one window; the other sees the held state within the polling interval and cannot reserve it. Select seats in both windows before pressing reserve to observe server-side conflict handling.
3. Wait for expiry or cancel a reservation; it becomes available again. Reloading restores an active hold for the signed-in customer.
4. Reserve seats and select **Simulate payment**. The checkout creates an idempotent payment intent, completes a transaction, and displays QR tickets.
5. Copy a ticket code. Sign in as admin, choose the event, and paste the token (a keyboard-emulating QR scanner also works). The first scan is accepted and a second is rejected as already scanned. The admin can create new events and see inventory/revenue totals.

## Architecture

```mermaid
flowchart TD
  Browser[Next.js customer and admin UI] -->|HTTPS in deployment / JSON| API[Next.js Node.js route handlers]
  API -->|SQL transactions and row locks| PG[(PostgreSQL: source of truth)]
  API -->|Best-effort rate limits and expiry hints| R[(Redis)]
  W[Expiry worker] -->|FOR UPDATE SKIP LOCKED| PG
  W -->|Remove elapsed expiry hints| R
  Sim[Demo payment or signed webhook] --> API
  API -->|Signed QR payload| Browser
```

A modular monolith was selected over microservices: lower deployment complexity with a separate asynchronous worker. PostgreSQL owns all correctness-critical state. Redis stores rate-limit counters and advisory expiry hints; it is not a distributed seat lock or a durable job queue. The client polls inventory every 2.5 seconds. Polling is intentionally simpler than WebSockets for this version.

### Data model

```mermaid
erDiagram
 USERS ||--o{ HOLDS : reserves
 EVENTS ||--o{ SEATS : contains
 EVENTS ||--o{ HOLDS : receives
 HOLDS ||--o{ HOLD_SEATS : includes
 SEATS ||--o{ HOLD_SEATS : history
 HOLDS ||--o| PAYMENTS : initializes
 PAYMENTS ||--o{ PAYMENT_EVENTS : receives
 PAYMENTS ||--o| BOOKINGS : confirms
 BOOKINGS ||--o{ TICKETS : issues
 SEATS ||--o| TICKETS : assigned
 USERS ||--o{ BOOKINGS : owns
```

All monetary values are integer paise, calculated by the server. A unique constraint on ticket seat ID makes a duplicate ticket impossible even if application logic regresses. Booking, payment and ticket records are committed atomically.

### Concurrency and correctness

- **Reserve:** one transaction, advisory lock scoped to the customer (one active hold), then sorted seat-row locks (`FOR UPDATE`). Validate event start and every seat after locking. Reject the whole request on conflict. Expired seat leases may be reclaimed directly; the worker is not required for availability. Reservation expires after five minutes or at event start, whichever comes first.
- **Payment initialization:** serialize per customer/idempotency key using a transaction-level advisory lock. The same key and hold return the same payment record; reuse for another hold fails. A hold can have only one intent. The UI uses a deterministic key derived from the hold ID, so retries and reloads are consistent.
- **Confirmation:** lock payment, then hold, then associated seat rows in sorted order. Check expiry using database time, confirm ownership, check amount and record provider event ID. Write booking, seat status, ticket rows, hold status and payment status in a single transaction. Late successful payments become `refund_required`; no actual refund provider is integrated.
- **Expiry/cancellation:** lock one hold at a time then its ordered seat rows. Release only seats still owned by that hold, so delayed cleanup cannot release a newer reservation. Worker loops with `SKIP LOCKED` to permit multiple workers.
- **Admission:** HMAC-signed ticket ID plus an atomic conditional update (`scanned_at IS NULL`) scoped to the selected event. One of multiple simultaneous scans can succeed.
- **Failures:** transactions roll back; lock timeouts and serialization/deadlock failures return retryable HTTP 503. Retrying payment with the same key is safe. Reservation POST does not implement a client idempotency key; after an ambiguous failure, recover the active hold via `GET /api/holds/active`.

## Testing and measurements

```bash
npm test                 # dependency-free unit tests (Node 22)
npm run test:integration # needs initialized disposable PostgreSQL + npm dependencies
npm run typecheck
npm run build
```

Integration coverage: 50 contenders for one seat, overlapping multi-seat requests, one-active-hold invariant, expiry/reclaim with delayed payment, repeated checkout and webhook delivery, simultaneous QR scans, key reuse and cleanup.

For a live HTTP concurrency test against a **disposable local demo deployment**, execute:

```bash
CLIENTS=50 node scripts/load.mjs
```

The script creates a fresh one-seat event and 50 independent users, then sends concurrent authenticated requests. Expected invariant: exactly 1 HTTP 201 and 49 HTTP 409 responses. The script prints measured p50/p95/max latency and exits nonzero if the invariant fails. It leaves test users and events in the local DB. No throughput or latency figures are claimed until this test is actually run. The GitHub Actions workflow installs dependencies, initializes a PostgreSQL service, runs tests, typechecks and builds.

## API reference

See [API.md](API.md) for request examples, status codes and webhook signing. See [SECURITY.md](SECURITY.md) for limitations and deployment requirements.

## Repository layout

```
app/                       Next.js interface and API route handlers
lib/core.ts                Validation, HMAC, authentication utilities
lib/db.ts                  PostgreSQL pool and transaction helper
lib/booking.ts             Transactional booking domain logic
lib/redis.ts               Optional Redis integration
db/schema.sql              Database constraints and indexes
scripts/init.mjs           Schema initialization and sample data
scripts/worker.ts          Expiry processing
scripts/load.mjs           Concurrent HTTP benchmark
tests/                     Unit and database integration tests
.github/workflows/ci.yml   CI pipeline
compose.yaml, Dockerfile   Local reproducible service topology
```

## Verification at delivery

Seven unit tests were executed successfully using Node 22. Dependency installation was blocked by npm registry DNS/network access; Docker and PostgreSQL were not present. Integration tests, framework build, full typecheck and the browser UI have **not** been executed here. Dependency ranges are declared; a package lockfile could not be generated. Install locally, commit the generated lockfile, switch CI/Docker to `npm ci`, and run the tests before treating this as a verified release.

## Resume bullet (after local verification)

- Built a transactional event booking platform using Next.js, TypeScript, PostgreSQL and Redis; implemented deterministic row locking, expiring reservations, idempotent checkout, signed QR tickets and automated concurrency tests.
- Add measured concurrent-client count, conflict rate and p95 latency only after recording real results.
