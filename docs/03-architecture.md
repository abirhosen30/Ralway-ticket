# System Architecture & Technology Stack Proposal — Railway Ticket Booking System (v1)

> **Status:** Proposed for approval · **Role:** Software Architecture · **Last updated:** 2026-12-12
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [SRS (01-requirements.md)](01-requirements.md) · [Business Logic (02-business-logic.md)](02-business-logic.md) · [System Overview](architecture/system-overview.md) · [Data & Consistency](architecture/data-and-consistency.md) · [Decision Log](decisions/README.md)

---

## 1. Architectural Overview & Style

The v1 platform uses **two independent applications** (`client/` and `server/`, no monorepo, `npm`-managed) deployed as separate Vercel projects and backed by **MongoDB Atlas** ([ADR-0003](decisions/ADR-0003-modular-monolith.md), [ADR-0009](decisions/ADR-0009-vercel-and-atlas-deployment.md), [ADR-0012](decisions/ADR-0012-separate-client-server-and-openapi-contracts.md)):

- **`client/` (Next.js App Router):** Standalone Next.js project serving the responsive passenger booking UI, operator staff console, and admin UI.
- **`server/` (NestJS on Express):** Standalone NestJS modular monolith REST API (`/api/v1`) plus Better Auth (`/api/auth/*`) with isolated MongoDB collections.
- **OpenAPI-first contracts:** `server/` emits the authoritative `openapi.json` specification and RFC 7807 error codes; `client/` generates TypeScript API types and request helpers directly from OpenAPI (`ADR-0005`, `ADR-0012`).
- **MongoDB Atlas (Replica Set):** Single authoritative system of record supporting multi-document ACID transactions and partial unique indexes ([ADR-0004](decisions/ADR-0004-mongodb-and-transactions.md)).

### 1.1 High-level system architecture diagram

```mermaid
flowchart TB
    User["Passengers / Operator Staff / Admins (Browser)"]

    subgraph Vercel["Vercel Platform (v1 Hosting — Two Separate Projects)"]
        Web["Next.js Web App (client/)\nApp Router SSR + Client Seat Map"]
        API["NestJS Modular Monolith (server/)\nExpress Adapter · Serverless Functions\n/api/v1 REST + Better Auth (/api/auth/*)"]
        Cron["Scheduled Trigger\n(Vercel Cron / Worker TBD)"]
    end

    subgraph Data["Data & External Services"]
        Atlas[("MongoDB Atlas (Replica Set)\nSingle Logical DB per Env")]
        RateStore[("Shared Rate-Limit Store\n(Serverless-compatible TBD)")]
        Notify["Notification Provider\nEmail / SMS (TBD Q-008)"]
        Logs["Structured JSON Logs & Monitoring"]
    end

    User -->|"HTTPS (Same-Site /api/* Rewrite or Subdomain)"| Web
    Web -->|"REST /api/v1 + Better Auth (httpOnly Cookie / JWT)"| API
    Cron -->|"Authenticated Job Request"| API
    API -->|"Mongoose & Better Auth Adapter · TLS"| Atlas
    API -->|"Rate-limit checks"| RateStore
    API -.->|"Async Outbox Worker (After Commit)"| Notify
    API --> Logs
    Web --> Logs
```

### 1.2 Backend modular monolith & dependency boundaries

```mermaid
flowchart LR
    Bookings["bookings"] --> Inventory["inventory"]
    Bookings --> Catalog["catalog"]
    Bookings --> Scheduling["scheduling"]
    Bookings --> Identity["identity"]
    Inventory --> Scheduling
    Inventory --> Catalog
    Scheduling --> Catalog
    Catalog --> Operators["operators"]
    Identity --> Operators
    Passengers["passengers"] --> Identity
    Notifications["notifications"] -.->|"consumes outbox/events"| Bookings
    Reporting["reporting"] -.->|"reads bounded models"| Bookings
    Audit["audit"] -.->|"receives audit events"| Bookings
```

Inside each module (`modules/<module>/`), dependencies strictly follow:
`api/` (HTTP controllers, Zod boundary validation, RFC 7807 mapping) → `application/` (use cases, transaction coordination, authz/scope checks) → `domain/` (pure TypeScript entities, value objects, domain ports — **zero NestJS/Mongoose/Express imports**) ← `infrastructure/` (Mongoose schemas, repositories, provider adapters).

---

## 2. Component Responsibilities

### 2.1 Frontend (`client/`)
- **Framework:** Next.js (React App Router, TypeScript `strict: true`, standalone `npm` project).
- **Rendering split:** Prefer React Server Components for initial schedule/catalog views; use Client Components only where browser interactivity is required (seat-map selection, forms, Better Auth client actions).
- **Routing & cookies:** Prefer a same-origin `/api/*` rewrite from `client/` to `server/` or same-site subdomains (`crossSubDomainCookies`) so Better Auth `httpOnly` session cookies remain first-party (`system-overview.md` §4).
- **Validation & i18n:** Generate TypeScript types/client from `server/` OpenAPI (`openapi.json`); align form validation with the contract; externalize all UI strings for localization readiness (`Q-009`); target WCAG 2.1 AA accessibility (`NFR-037`).
- **Security boundary:** Never store session tokens or JWTs in `localStorage` or `sessionStorage`, never embed secrets, and never access MongoDB directly.

### 2.2 Backend (`server/`)

| Module | Primary responsibility | Owned collections |
|---|---|---|
| **`identity`** | Better Auth integration (`emailAndPassword` + Argon2id, `httpOnly` session cookies, `jwt` plugin, `admin` & `twoFactor` plugins), role assignment, session revocation | `users`, `sessions`, `accounts`, `verifications`, `jwks`, `two_factors` (`Q-018`) |
| **`operators`** | Operator lifecycle and staff-to-operator memberships | `operators`, `operator_memberships` |
| **`passengers`** | Account-holder profile management | `passenger_profiles` |
| **`catalog`** | Stations, routes, route stops, trains, coaches, seats, fares (`100` seats as data, archival only) | `stations`, `routes`, `route_stops`, `trains`, `coaches`, `seats`, `fares` |
| **`scheduling`** | Scheduled departures/trips and service calendars (`UTC` storage, `Asia/Dhaka` schedule definitions) | `trips`, `service_calendars` |
| **`inventory`** | Advisory seat availability, authoritative seat allocation, partial unique index protection, cancellation release | `seat_allocations` |
| **`bookings`** | Booking aggregate, `booking_passengers`, snapshots, unique public references, atomic booking & cancellation orchestration | `bookings`, `booking_passengers` |
| **`notifications`** | Outbox persistence, idempotent async worker claiming & retry backoff, provider port (`Q-008`) | `notification_outbox`, `notification_templates` (`TBD`) |
| **`reporting`** | Bounded, paginated, or precomputed operator/admin reports (`Q-010`) | Derived read models (`TBD`) |
| **`audit`** | Append-only immutable audit trail and admin query access | `audit_events` |
| **`platform`** | Typed startup config validation, health/readiness endpoints, structured logging, correlation IDs, `idempotency_keys` | `idempotency_keys` |

### 2.3 Database (MongoDB Atlas + Mongoose)
- **System of record:** One logical database per environment (`local` replica set, `preview` Atlas, `production` Atlas).
- **Strict ownership:** No module may read or write another module's collections directly; cross-module calls use exported application services or ports.
- **Data conventions ([ADR-0011](decisions/ADR-0011-money-time-identifiers.md)):** Integer `poisha` (`BDT`), UTC `ISO 8601` instants, application-generated `UUIDv7` `_id` strings, `strict: true` Mongoose schemas, and versioned migration/index scripts (`autoIndex: false` in production).

---

## 3. Core Data Flows

### 3.1 Advisory Search & Seat Map (`GET /api/v1/trips`, `GET /api/v1/trips/{id}/seats`)
1. Client sends origin, destination, and `Asia/Dhaka` travel date.
2. `scheduling` queries indexed `trips` (converted to UTC boundaries) and `catalog` metadata.
3. `inventory` checks active `seat_allocations` for the trip(s) to compute **advisory** availability (zero PII returned).
4. Client renders seats/fares (`TODO(Q-002, Q-004)`), clearly treating availability as non-locked until booking submission.

### 3.2 Atomic Booking Creation (`POST /api/v1/bookings`)
1. API verifies Better Auth session cookie or JWT, evaluates RBAC + validation (Zod boundary schemas aligned with OpenAPI), and checks `Idempotency-Key` scoped by `(actorId, operation, key)`:
   - Matching payload hash → replay stored response.
   - Different payload hash → reject (`409`/`422`).
2. `bookings` starts a **single MongoDB multi-document transaction** (`ADR-0004`):
   - `inventory` re-reads trip bookability and seat validity, then inserts active `seat_allocations`.
   - Partial unique index `{ tripId: 1, seatId: 1 }` (`status: "active"`) prevents concurrent double allocation; duplicate key (`11000`) aborts transaction → `409 Conflict`.
   - `bookings` inserts `bookings` (with immutable trip/route/fare snapshot and unique public reference) and `booking_passengers`.
   - Same transaction inserts `audit_events`, `notification_outbox` (`BookingConfirmed`), and `idempotency_keys` completion record.
3. Transaction commits → returns `201 Created` (no payment in v1).

### 3.3 Atomic Cancellation (`POST /api/v1/bookings/{id}/cancel`)
1. API verifies Better Auth session cookie or JWT, enforces IDOR/operator scope (`passenger` own booking, `operator` own `operatorId`, or `admin` per `Q-012`), and checks `Idempotency-Key`.
2. Inside one MongoDB transaction, `bookings` validates cancellation eligibility (`TODO(Q-001)`), transitions booking → `Cancelled`, instructs `inventory` to release active `seat_allocations` → `Released`, and inserts `audit_events`, `notification_outbox` (`BookingCancelled`), and `idempotency_keys`.
3. Returns `200 OK` with an explicit notice that **no monetary refund is issued in v1**.

### 3.4 Asynchronous Notification Delivery (`notification_outbox`)
1. Scheduled trigger (Vercel Cron or dedicated worker) invokes an authenticated, idempotent job endpoint.
2. `notifications` claims pending outbox records atomically (`findOneAndUpdate`), dispatches via the approved provider adapter (`Q-008`), marks sent or schedules exponential retry, and moves exhausted poison items to a failed/alerted state. Delivery failure never rolls back a booking.

---

## 4. Authentication, Security & External Services

### 4.1 Authentication & Authorization ([ADR-0013](decisions/ADR-0013-better-auth-jwt-and-rbac.md))
- **Better Auth engine (`server/`):** Mounted in NestJS with `@better-auth/mongo-adapter` (global body parser disabled/configured per Better Auth NestJS integration). Passwords use **Argon2id** (custom password hash/verify override) with OWASP-aligned parameters, generic login error messages, and rate-limited auth endpoints.
- **Session cookies & JWTs:** Primary browser authentication uses Better Auth `httpOnly`, `Secure`, `SameSite` signed session cookies backed by MongoDB `sessions`, paired with `session.cookieCache` (`strategy: "jwt"`) and Better Auth's `jwt` plugin (`/api/auth/token` + JWKS) for stateless JWT verification where needed. Never store tokens in `localStorage`.
- **Authorization:** Deny by default; role (`passenger`, `operator`, `admin`), ownership, and `operatorId` checks enforced inside the application/service layer.
- **Privileged accounts:** Better Auth `admin` plugin for role administration and `twoFactor` plugin for `admin`/`operator` MFA before launch unless risk is formally accepted (`Q-018`).

### 4.2 Defense-in-depth Security Controls
- **Target baseline:** OWASP ASVS Level 2 (`NFR-032`).
- **Input & query safety:** Strict Zod parsing, unknown-field stripping, explicit rejection of `$` and `.` keys (NoSQL injection defense), sort/filter allowlists, and `maxTimeMS` on reporting/admin queries.
- **HTTP & origin security:** Explicit CORS allowlist (never `*` with credentials), CSRF protection on cookie-authenticated state-changing endpoints, HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and frame restrictions.
- **Data & secrets:** Secrets via Vercel environment variables only (validated at startup, no default secret fallbacks); least-privilege MongoDB Atlas user per environment; PII minimized and redacted from structured JSON logs; immutable `audit_events`.

### 4.3 External Services Matrix

| Service | Role | v1 Status | Notes |
|---|---|---|---|
| **Vercel** | Web + API hosting, preview environments, optional Cron | **Accepted** | Serverless constraints apply ([ADR-0009](decisions/ADR-0009-vercel-and-atlas-deployment.md)). |
| **MongoDB Atlas** | Primary DB, transactions, PITR backups | **Accepted** | Replica set mandatory (`ADR-0004`). |
| **Notification provider** | Email / SMS transactional delivery | **TBD (`Q-008`, `Q-018`)** | Abstracted behind port; no SDK added until chosen. |
| **Shared rate-limit store** | Distributed counters across serverless instances | **TBD (Phase 1)** | Required by `AGENTS.md` §10 for auth/search/booking limits. |
| **Log drain / APM** | External production logs, metrics, alerting | **TBD (Operations)** | Needed beyond Vercel default retention (`scope-v1.md` §7). |
| **Payment gateway** | Online payments / refunds | **Excluded in v1** | Explicitly out of scope (`ADR-0001`). |

---

## 5. Scalability, Deployment & Operability

- **Serverless execution model:** Stateless NestJS handlers on Vercel; MongoDB client/connection cached across warm invocations with tuned pool sizes to avoid exhausting Atlas connections.
- **No WebSockets in v1:** Availability uses request-time revalidation and polling (`Q-016`) due to serverless runtime limits.
- **Reporting isolation:** Heavy reports never run unbounded aggregations in user request paths; bounded queries, projections, `maxTimeMS`, or precomputed read models/async generation are used (`NFR-010`, `NFR-016`).
- **Environments & CI/CD:** `local` (Docker MongoDB replica set) → `preview` (Vercel preview + synthetic Atlas DB) → `production` (Vercel prod + Atlas prod with backups & tested restore drill). CI enforces lint, strict typecheck, unit tests, real replica-set concurrency/integration tests, OpenAPI contract checks, build, secret scanning, and pre-release Playwright E2E.
- **Observability:** Correlation IDs per request, structured JSON logs (zero PII/tokens), liveness/readiness health endpoints, error/latency/outbox-backlog alerts.

---

## 6. Technology Choices & Justification

| Layer / Concern | Choice | Justification |
|---|---|---|
| **Language** | TypeScript (`strict: true`) | End-to-end type safety across API, web, and contracts; catches boundary bugs early. |
| **Frontend** | Next.js + React (App Router) | SSR/RSC performance for search pages, clean Vercel integration, accessible form/UI patterns. |
| **Backend** | NestJS (Express adapter) | Strong modular boundaries, DI for domain ports, clean layering, portable off serverless if needed. |
| **Database / ODM** | MongoDB Atlas + Mongoose | Multi-document ACID transactions, partial unique indexes for seat locks, flexible snapshot documents. |
| **Contracts** | REST (`/api/v1`), OpenAPI, Zod | `server/` validates with Zod and publishes `openapi.json`; `client/` generates TypeScript types via OpenAPI codegen (`ADR-0012`). |
| **Auth** | Better Auth (Argon2id, cookies + JWT) | Managed session lifecycle, `httpOnly` cookies + JWT plugin, OWASP-aligned Argon2id, `admin` & `twoFactor` plugins (`ADR-0013`). |
| **Projects / CI** | `npm` (`server/`, `client/`), Jest/Supertest, Vitest, Playwright | Independent `npm` lockfiles/deploys plus layered testing from domain unit tests to replica-set concurrency & E2E. |

---

## 7. Key Architectural Trade-offs & Related ADRs

| Trade-off | Chosen direction | Risk / Cost | Mitigation & Revisit Trigger | ADR |
|---|---|---|---|---|
| **Modular monolith vs microservices** | Modular monolith | Requires discipline to avoid cross-module schema coupling | Layer rules + lint/architecture checks; extract later if scaling/team demands | [ADR-0003](decisions/ADR-0003-modular-monolith.md) |
| **Vercel serverless API vs dedicated container** | Vercel serverless API in v1 | Cold starts, execution time limits, dynamic egress IPs for Atlas, no WebSockets | Connection reuse, bounded queries, TLS + least-privilege DB user; revisit on timeout/pool/egress pressure | [ADR-0009](decisions/ADR-0009-vercel-and-atlas-deployment.md) |
| **No payments in v1** | Confirmed bookings without payment | Cannot collect fares online yet | Cleanly isolated booking total snapshots (`poisha`); add payment module via future ADR | [ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md) |
| **Single-operator v1 vs multi-tenant day-1** | `operatorId` scoping from day 1 | Slight schema/query overhead while serving 1 operator | Prevents costly migration later; proven by cross-operator negative tests | [ADR-0006](decisions/ADR-0006-operator-ready-tenancy.md) |
| **Partial unique index vs distributed lock** | MongoDB partial unique index + TX | Requires replica set in local & CI | Docker replica set in local/CI; 100% immune to stateless multi-instance races | [ADR-0004](decisions/ADR-0004-mongodb-and-transactions.md) |
| **Transactional outbox vs inline notifications** | Outbox + async worker | Slight notification delay; requires cron/worker | Protects booking commits from provider outages | [ADR-0007](decisions/ADR-0007-outbox-and-async-notifications.md) |

All 13 architectural records are indexed in [docs/decisions/README.md](decisions/README.md) ([ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md)–[ADR-0013](decisions/ADR-0013-better-auth-jwt-and-rbac.md)).

---

## 8. Approval & Open Decisions Before Finalizing

Before marking this architecture **Accepted** and unlocking Phase 1 scaffolding, please confirm:

1. **Architecture sign-off:** Do you approve the modular monolith module split, separate Vercel deployments (`client/` and `server/`), same-site `/api/*` rewrite or subdomain cookie approach, and `ADR-0003`–`ADR-0007`, `ADR-0010`, `ADR-0011` (alongside accepted `ADR-0009`, `ADR-0012`, `ADR-0013`)?
2. **Inventory model impact (`Q-005`):** Should v1 seat inventory be **whole-trip only** (`(tripId, seatId)` uniqueness) or **segment-based** across intermediate stops (`A → B` and `B → C`)?
3. **Background jobs & rate-limit store (Phase 1/4 ops):**
   - Which **shared rate-limit store** should be used on Vercel (e.g., managed Redis/Upstash vs MongoDB-backed limiter)?
   - Should async outbox delivery (and holds expiry if `Q-011` requires it) use **Vercel Cron** or a **separate worker**?
4. **Notification & auth dependencies (`Q-008`, `Q-018`):** Which email/SMS provider is approved, and are email verification, password reset, and `operator`/`admin` MFA mandatory for v1 launch?
5. **Remaining Phase 0 docs:** Should the remaining referenced engineering/operations docs (`security.md`, `testing.md`, `git-and-review.md`, `environments-and-deployment.md`, `observability.md`, `roadmap.md`) be completed before Phase 1 starts?
