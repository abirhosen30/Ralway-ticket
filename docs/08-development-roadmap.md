# Development Roadmap — Railway Ticket Booking System (v1)

> **Status:** Active execution (living roadmap) · **Role:** Senior Engineering Manager · **Last updated:** 2026-12-14
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [README.md](../README.md) · [V1 Scope](product/scope-v1.md) · [SRS (01-requirements.md)](01-requirements.md) · [Business Logic (02-business-logic.md)](02-business-logic.md) · [Architecture (03-architecture.md)](03-architecture.md) · [Database Design (04-database-design.md)](04-database-design.md) · [API Design (05-api-design.md)](05-api-design.md) · [OpenAPI 3.1](openapi.yaml) · [UI/UX Design (06-ui-ux-design.md)](06-ui-ux-design.md) · [Security & Testing (07-security-testing.md)](07-security-testing.md) · [Decision Log](decisions/README.md)

> **Current status (2026-12-14):** Phase 0 is complete. **Phase 1 is the active contract phase** and is mostly implemented (separate `server/` + `client/`, CI, typed env/config, health probes, Better Auth wiring, OpenAPI client codegen path). The codebase also contains partial Phase 2–4 implementation (catalog/scheduling/search/booking/cancel/reporting/admin/outbox/UI), and Phase 5 hardening artifacts have started. Baseline rate limiting is now wired in `server/` (Mongo atomic counter adapter; `/api/auth` middleware; booking create/cancel and trip search/seat-map guards). Items depending on unresolved `Q-001`–`Q-019` remain gated; do not invent business rules (`TODO(Q-xxx)` stays until resolved). Runtime verification gaps remain (real MongoDB replica-set concurrency/index/load evidence, Playwright+axe E2E, restore drill).

---

## 1. Delivery Strategy: Separate `server/` and `client/` Execution Model

1. **Two independent `npm` projects (`ADR-0012`):** `server/` (NestJS modular monolith on Express + MongoDB Atlas + Better Auth) and `client/` (Next.js App Router + `better-auth/client` + OpenAPI-generated types) are developed, tested, and deployed as separate Vercel projects without a monorepo.
2. **Server-first sequencing rule:** For every vertical slice, **`server/` domain logic, MongoDB persistence, API endpoints, and OpenAPI contract updates must land before dependent `client/` integration tasks**.
3. **How independent parallel work happens without blocking:**
   - **Pre-API parallel tracks:** While `server/` builds core infrastructure (MongoDB connection pooling, Better Auth setup, domain modules), `client/` can independently build its App Router shell, design system primitives, accessible layout/seat-map UI shells, and `i18n` message catalogs against the frozen [openapi.yaml](openapi.yaml) contract.
   - **Module-internal parallelism:** Within `server/`, pure `domain/` entities/policies (zero NestJS/Mongoose imports) and unit tests can be built in parallel with `infrastructure/` schemas and index migration scripts.
   - **Contract handoff:** Once a `server/` endpoint updates [openapi.yaml](openapi.yaml), `client/` runs OpenAPI TypeScript codegen and wires real pages/forms.

---

## 2. Phases, Milestones & Critical Path

| Phase | Milestone | Primary Goal | Exit Gate |
|---|---|---|---|
| **Phase 0** *(Complete)* | **M0: Foundation Sign-off** | Approve architecture, ADRs, API/DB/UX/Security docs, and resolve blocking `Q-xxx` items (or defer non-Phase-1 questions). | Project owner approves Phase 0 checklist ([AGENTS.md](../AGENTS.md#15-current-blockers-and-phase-0-exit-criteria)) and authorizes Phase 1. |
| **Phase 1** | **M1: Skeleton, Auth & Contract Pipeline** | Bootstrap `server/` & `client/` with `npm`, CI gates, MongoDB Atlas replica-set connectivity, Better Auth + Argon2id + JWT/cookies, OpenAPI codegen sync, and health probes. | CI green (`lint`, `typecheck`, unit, replica-set test, OpenAPI sync); `/api/v1/health/ready` and Better Auth login/session work across separate `client/` and `server/` Vercel previews. |
| **Phase 2** | **M2: Catalog, Scheduling & Staff Console** | Implement `operators`, `catalog` (stations, routes, trains, coaches, seats, fares), `scheduling` (calendars, trips), and `/operator/*` + `/admin/operators` UI. | Operator staff can define a route, a train with data-driven `100` seats, and publish a `bookable` trip; cross-operator isolation tests pass. |
| **Phase 3** | **M3: Search, Seat Map, Booking & Cancellation** | Implement public search, advisory seat map, atomic booking (`Idempotency-Key`, partial unique index, `409`), booking history, atomic no-refund cancellation, and passenger UI. | 10-way concurrent booking test against real replica set passes (`TC-001`–`TC-006`); Playwright E2E `search → book → cancel` passes. |
| **Phase 4** | **M4: Outbox Notifications, Reports & Admin** | Implement async `notification_outbox` worker (`Q-008`), conditional hold expiry (`Q-011`), bounded reporting (`Q-010`), user/role admin (`Q-012`), and audit UI. | Outbox retries idempotently without blocking bookings (`TC-017`); operator reports bounded; admin role/audit workflows verified. |
| **Phase 5** | **M5: Hardening & Production Launch** | Full OWASP ASVS Level 2 security verification, load tests, accessibility audit (`WCAG 2.1 AA`), backup/restore drill, observability alerts, and runbooks. | All `TC-001`–`TC-020` pass; restore drill & runbooks signed off; production Vercel + Atlas go-live approved. |

```mermaid
flowchart LR
    P0["Phase 0: Foundation & Q-xxx Sign-off"] --> P1["Phase 1: Skeleton, Better Auth, OpenAPI & CI"]
    P1 --> P2S["Phase 2 Server: Operators, Catalog & Scheduling API"]
    P1 --> P2C_Prep["Phase 2 Client Prep: Shells, Design System, i18n"]
    P2S --> P2C["Phase 2 Client: Operator Staff Console"]
    P2S --> P3S["Phase 3 Server: Search, Seat Map, Booking & Cancel TX"]
    P2C_Prep --> P3C_Prep["Phase 3 Client Prep: Accessible SeatMap & Form Components"]
    P3S --> P3C["Phase 3 Client: Passenger Search, Booking & History"]
    P3C_Prep --> P3C
    P3S --> P4S["Phase 4 Server: Outbox Worker, Reports & Admin API"]
    P4S --> P4C["Phase 4 Client: Reports, Admin & Audit Console"]
    P3C --> P5["Phase 5: Security Audit, Load Test, E2E, Restore Drill & Go-Live"]
    P4C --> P5
```

---

## 3. Client vs. Server Responsibilities

| Area | `server/` Responsibilities (NestJS + MongoDB + Better Auth) | `client/` Responsibilities (Next.js App Router) |
|---|---|---|
| **Project & CI** | Own `package.json`, `package-lock.json`, `tsconfig.json`, ESLint/Prettier, Jest + Supertest, Docker MongoDB replica-set scripts, Vercel API config. | Own `package.json`, `package-lock.json`, `tsconfig.json`, ESLint/Prettier, Vitest + RTL, OpenAPI codegen scripts, Vercel Web config. |
| **Contracts** | Authoritative Zod boundary validation, RFC 7807 `ProblemDetails` exception filter, OpenAPI `3.1` generation (`openapi.json`). | Generate TypeScript API types & typed fetchers from `server/` OpenAPI; align client Zod form schemas; never drift from spec. |
| **Auth & Security** | Mount Better Auth (`/api/auth/*`) with `@better-auth/mongo-adapter`, Argon2id, `httpOnly` session cookies, `jwt` plugin, `admin` & `twoFactor` plugins; enforce RBAC, IDOR, `operatorId` scoping, CORS/trustedOrigins, rate limits. | Integrate `better-auth/client` (`credentials: "include"`), SSR session checks, login/register/2FA pages, `/api/*` rewrite or cross-origin fetch; **zero tokens in `localStorage`**. |
| **Domain & Data** | Modular monolith (`domain/`, `application/`, `infrastructure/`, `api/`), UUIDv7 IDs, integer `poisha` (`BDT`), UTC storage, ACID transactions, partial unique indexes, `audit_events`, `notification_outbox`. | Server Components for initial SSR views; Client Components for `InteractiveSeatMap`, booking/staff forms; `Asia/Dhaka` & `BDT` display via `Intl`; externalized `i18n` keys; WCAG 2.1 AA. |

---

## 4. Detailed Epics & Tasks

> Priority legend: **`P0`** = Critical path / release blocker · **`P1`** = High priority core feature · **`P2`** = Important operational / hardening enhancement.

### Phase 1 — Project Skeleton, Auth & Contract Pipeline

#### Epic EP-01: Independent Project Bootstrap, CI & Platform Core
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-101** | `server/` | `P0` | Initialize standalone `server/` NestJS (`Express` adapter) project with `npm`, strict TypeScript, ESLint/Prettier, typed Zod startup env config (no secret defaults), and structured JSON logger (correlation ID, PII redaction). | Phase 0 approval | `T-102`, `T-105` | `server/` builds cleanly; `process.env` only read in config module; `console.log` banned by ESLint; module-boundary lint rule configured. | Config validation unit tests; lint + `tsc --noEmit`. |
| **T-102** | `client/` | `P0` | Initialize standalone `client/` Next.js App Router project with `npm`, strict TypeScript, ESLint/Prettier, typed public/server env config, security headers, and `i18n` message-catalog scaffolding (`TODO(Q-009)`). | Phase 0 approval | `T-101`, `T-103` | `client/` builds cleanly; zero secrets in client bundle; base layout with skip-link & `LiveAnnouncer` ready. | Vitest smoke test; lint + `tsc --noEmit`. |
| **T-103** | `server/` | `P0` | Configure MongoDB Atlas / local Docker replica-set (`rs0`) pooled Mongoose connection, versioned index migration runner (`autoIndex: false` in prod), `platform` primitives (UUIDv7, `Money` poisha, `DhakaDate`, RFC 7807 filter), and `/api/v1/health/live` + `/health/ready`. | `T-101` | `T-102` | Health probes return `200`/`503` accurately; shared kernel contains zero business logic; unit tests cover `Money` & UTC/`Asia/Dhaka` helpers. | Unit tests (`Money`, time); Supertest `/health/*` against real replica set. |
| **T-104** | `server/` | `P0` | Set up shared serverless rate-limit store (TBD Phase 1 ops decision) and `$`/`.` NoSQL injection query-sanitization guard/pipe. | `T-101` | `T-103`, `T-105` | Rate limiter works across stateless calls (`429` + `Retry-After`); `$` and `.` keys rejected with `400`. | Supertest tests (`TC-012`, `TC-014`). |
| **T-105** | `server/` + `client/` | `P0` | Configure OpenAPI `3.1` spec generation/export in `server/`, TypeScript codegen in `client/`, and CI workflows (PR checks: lint, `tsc`, unit, replica-set integration, OpenAPI sync, secret scan, `npm audit`). | `T-101`, `T-102` | `T-103` | Running codegen reproduces `client/` API types with zero diff; CI fails on contract drift or committed secrets. | CI pipeline verification run. |

#### Epic EP-02: Better Auth, Identity, RBAC & User Profile
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-106** | `server/` | `P0` | Mount Better Auth in `server/` (`identity` module) with `@better-auth/mongo-adapter`, custom **Argon2id** hash/verify, `httpOnly`/`Secure`/`SameSite` cookies, `cookieCache` (`strategy: "jwt"`), `jwt` plugin, `admin` & `twoFactor` plugins (`Q-018`), `trustedOrigins`, and CORS allowlist. | `T-103`, `T-104` | `T-107` | `/api/auth/*` sign-up (`role` fixed to `passenger`), sign-in, sign-out, `/get-session`, `/token`, `/.well-known/jwks.json` work; passwords hashed with `$argon2id$`. | Integration tests on real MongoDB (`TC-010`, `TC-011`, `TC-013`). |
| **T-107** | `server/` | `P0` | Implement NestJS auth guard (accepting Better Auth session cookie or JWKS Bearer JWT), deny-by-default global guard + `@Public()`, `GET /api/v1/users/me`, `GET/PATCH /api/v1/passengers/me` (optimistic `version`), and `operator_memberships` scope resolver. | `T-106` | — | Unauthenticated calls return `401`; non-owned profile/role access denied; stale `version` returns `409`. | Auth guard unit tests; Supertest positive/negative tests (`TC-009`). |
| **T-108** | `client/` | `P0` | Integrate `better-auth/client` (`credentials: "include"` / `/api/*` rewrite), build `/auth/login`, `/auth/register`, conditional `/auth/two-factor` (`Q-018`), `/profile`, and SSR route-protection helpers. | `T-102`, `T-105`, `T-106`, `T-107` | `T-201` | Login/register/logout/profile flows work end-to-end across `client/` and `server/` Vercel previews with zero tokens in `localStorage`. | Vitest/RTL form & error-state tests; Playwright auth smoke test. |

---

### Phase 2 — Operators, Catalog, Scheduling & Staff Console

#### Epic EP-03: Operators & Catalog Management (`operators`, `catalog`)
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-201** | `server/` | `P0` | Implement `operators` module (`operators`, `operator_memberships` schemas & indexes) and `/api/v1/admin/operators*` + `.../memberships*` endpoints (`admin` only, `audit_events` on mutations). | `T-107` | `T-108` | Admin can create/update/archive operators and assign/revoke `operator_memberships`; non-admins get `403`. | Unit + Supertest admin & audit tests. |
| **T-202** | `server/` | `P0` | Implement Stations & Routes (`stations`, `routes`, `route_stops` collections, domain validation, `(operatorId, code)` unique indexes, `/archive`, and `/api/v1/stations*` + `/api/v1/routes*`). | `T-201` | `T-203` | Staff creates/updates/archives stations & multi-stop routes within derived `operatorId`; cross-operator access returns `403`/`404`. | Unit + replica-set integration + cross-operator negative tests (`TC-007`). |
| **T-203** | `server/` | `P0` | Implement Trains, Coaches & Seats (`trains`, `coaches`, `seats`) enforcing data-driven `configuredSeatCount` (`100` in v1, `TODO(Q-002, Q-003)`), unique `(trainId, code)` / `(coachId, seatNumber)`, `/archive`, and `/api/v1/trains*`. | `T-201` | `T-202` | Cannot exceed `configuredSeatCount` when adding coaches/seats (`422`); zero hardcoded `100` in domain logic. | Domain capacity unit tests; Supertest CRUD/archive tests. |
| **T-204** | `server/` | `P1` | Implement Fares module (`fares` collection, integer `poisha` `BDT`, `/api/v1/fares*`) once `Q-004` fare rules are answered. **Blocked by `Q-004`.** | `T-202`, `Q-004` | `T-205` | Fares validate integer `poisha >= 0` (`BDT`), effective UTC windows, and operator scoping. | Unit tests (`INV-010` no floats); Supertest tests. |
| **T-205** | `server/` | `P0` | Implement Scheduling (`service_calendars`, `trips` with embedded `stops[]` and `stopStationIds`, `/api/v1/service-calendars*`, `/staff/trips`, `/trips` POST/PATCH/publish/cancel/archive). **Calendar recurrence & disruption blocked by `Q-005`, `Q-019`.** | `T-202`, `T-203` | `T-204` | `publish` validates route & full seat inventory before setting `status: "bookable"`; `serviceDateDhaka` converts accurately to UTC. | Unit (timezone boundaries `TC-016`) + integration tests. |
| **T-206** | `client/` | `P1` | Build reusable `StaffShell`, `DataTable` + `CursorPager`, `ConfirmActionModal` (Archive), and `/operator` + `/operator/stations`, `/routes`, `/trains`, `/fares`, `/schedules` pages using OpenAPI-generated types. | `T-105`, `T-108`, `T-202`, `T-203`, `T-205` | `T-301`, `T-302` | Staff can manage catalog & publish a bookable trip via UI; stale `version` triggers `409` reload prompt. | Vitest/RTL component & form validation tests. |

---

### Phase 3 — Search, Seat Selection, Atomic Booking & Cancellation

#### Epic EP-04: Public Journey Search & Advisory Seat Map (`scheduling`, `inventory`)
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-301** | `server/` | `P0` | Implement `GET /api/v1/trips` (indexed `{ status: "bookable", serviceDateDhaka, stopStationIds }` search, stop-order check, cursor pagination, rate-limited, zero PII) and `GET /api/v1/trips/{tripId}`. | `T-205` | `T-206`, `T-302` | Overnight `Asia/Dhaka` trips match correct `serviceDateDhaka`; advisory seat counts accurate; zero PII leaked. | Unit (`TC-016`) + Supertest search & pagination tests. |
| **T-302** | `server/` | `P0` | Implement `GET /api/v1/trips/{tripId}/seats` returning coaches, seats (`TODO(Q-002)`), and advisory `isAvailable` derived from `seat_allocations` (`legIndexes` overlap per `Q-005`), rate-limited and zero PII. | `T-205`, `Q-002`, `Q-005` | `T-206`, `T-301` | Seat map reflects released vs active allocations accurately; invalid stop sequence returns `422`. | Integration tests on real MongoDB; Supertest contract tests. |
| **T-303** | `client/` | `P0` | Build `/` Home, `/trips` Search Results, and `/trips/[tripId]` `InteractiveSeatMap` (keyboard arrow/tab grid, dual-encoded non-color states, advisory notice, mobile sticky summary bar, `Q-016` refresh/polling). | `T-108`, `T-301`, `T-302` | `T-304` | Passenger searches trips, navigates seat map by keyboard/screen reader, and passes selected `seatIds` to `/bookings/new` (surviving login redirect). | Vitest/RTL `InteractiveSeatMap` keyboard & ARIA tests. |

#### Epic EP-05: Atomic Booking & No-Refund Cancellation (`bookings`, `inventory`, `platform`)
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-304** | `server/` | `P0` | Implement `idempotency_keys` service (`{ actorId, operation, key }` unique index + SHA-256 request-hash check) and `inventory` transactional seat-allocation port with multikey partial unique index `{ tripId, seatId, legIndexes }` (`status in ["held", "active"]`) + transient tx retry wrapper. | `T-205`, `Q-005` | `T-303` | Duplicate active allocation throws `E11000` and aborts tx (`409`); idempotent replay & hash mismatch (`409`) verified. | Real replica-set concurrency tests (`TC-001`, `TC-002`, `TC-003`, `TC-004`, `TC-005`). |
| **T-305** | `server/` | `P0` | Implement `POST /api/v1/bookings`, `GET /api/v1/bookings`, `GET /api/v1/bookings/{bookingId}` (atomic TX writing `bookings`, `booking_passengers`, `seat_allocations`, `audit_events`, `notification_outbox`, `idempotency_keys`; IDOR & operator scope; `paymentRequired: false`). **Blocked by `Q-004`, `Q-006`, `Q-007`, `Q-011`.** | `T-204`, `T-304`, `Q-006`, `Q-007` | `T-303` | Booking snapshots trip/fare/passengers (`TC-015`); PNR `reference` unique; `passenger` cannot read others' bookings (`TC-008`); operator scoped (`TC-007`). | Replica-set integration, IDOR/authz negative tests, Supertest contract tests. |
| **T-306** | `server/` | `P0` | Implement `POST /api/v1/bookings/{bookingId}/cancel` (atomic TX transitioning booking → `cancelled`, releasing `seat_allocations` → `released`, writing `audit_events` + `notification_outbox` + `idempotency_keys`, returning `refundIssued: false`). **Blocked by `Q-001`, `Q-012`.** | `T-305`, `Q-001`, `Q-012` | — | Cancelled seats become immediately bookable (`TC-006`); ineligible/past-cutoff returns `422`; idempotent retry safe. | Replica-set integration + policy unit tests + authz tests. |
| **T-307** | `client/` | `P0` | Build `/bookings/new` (passenger form + `Idempotency-Key` + `409` recovery preserving inputs), `/bookings/[id]/confirmation`, `/dashboard`, `/bookings`, `/bookings/[id]` (PNR card + no-refund Cancel Modal), and `/operator/bookings`. | `T-303`, `T-305`, `T-306` | `T-401` | Complete UI journey works end-to-end; `409` offers seat reselection without losing typed passenger data; `503` retries with same `Idempotency-Key`. | Vitest/RTL form/error tests; Playwright `search → book → cancel` E2E (`TC-020`). |

---

### Phase 4 — Async Notifications, Reporting, Audit & Admin Governance

#### Epic EP-06: Transactional Outbox & Scheduled Workers (`notifications`, `inventory`)
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-401** | `server/` | `P1` | Implement `POST /api/v1/internal/jobs/notifications/dispatch` (`cronAuth`, atomic `findOneAndUpdate` claiming, exponential backoff retry, poison-row alerting) + provider adapter (`Q-008`) and optional `/internal/jobs/holds/expire` + `/bookings/{id}/confirm` (`Q-011`). **Blocked by `Q-008`, `Q-011`.** | `T-305`, `Q-008` | `T-307`, `T-402`, `T-403` | Outbox retries idempotently under provider failures (`TC-017`); unauthenticated cron calls return `401`/`403` (`TC-018`). | Integration tests (overlapping claims, backoff); Supertest `cronAuth` tests. |

#### Epic EP-07: Operational Reporting, User/Role Admin & Audit UI (`reporting`, `audit`, `identity`)
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-402** | `server/` | `P1` | Implement `GET /api/v1/reports/bookings-summary` (bounded `fromDateDhaka`/`toDateDhaka` span, `maxTimeMS`, `operatorId` scoped or global for `admin`). **Blocked by `Q-010`.** | `T-306`, `Q-010` | `T-401`, `T-403` | Reports never run unbounded aggregations; `operator` cannot query other operators. | Integration + performance query-plan check + authz negative tests. |
| **T-403** | `server/` | `P1` | Implement `/api/v1/admin/users*` (list, get, `PATCH .../role` with last-admin guard `Q-012` + Better Auth session revocation, `POST .../disable`) and `GET /api/v1/admin/audit-events` (cursor-paginated, `maxTimeMS`). | `T-201`, `Q-012` | `T-401`, `T-402` | Disabled/demoted user's active Better Auth sessions fail immediately (`TC-009`); last admin protected (`TC-011`); `audit_events` append-only. | Replica-set integration + security matrix tests. |
| **T-404** | `client/` | `P1` | Build `/operator/reports`, `/admin` Dashboard, `/admin/operators*`, `/admin/users`, and `/admin/audit-events` UI pages. | `T-206`, `T-402`, `T-403` | — | Admins manage operators, memberships, roles, and filter immutable audit trails; non-admins receive `403`. | Vitest/RTL + Playwright admin E2E tests. |

---

### Phase 5 — Security Hardening, Performance, Accessibility & Production Launch

#### Epic EP-08: Pre-Launch Verification, Observability & Operations
| ID | App | Priority | Task | Depends On | Parallel With | Acceptance Criteria & Deliverables | Required Tests |
|---|---|---|---|---|---|---|---|
| **T-501** | `server/` | `P0` | Execute full automated OWASP ASVS Level 2 security & role/endpoint matrix test suite (`TC-007`–`TC-014`, `TC-018`, `TC-019`) + header/CSP/CORS verification across preview deployments. | `T-403` | `T-502`, `T-503` | Zero high/critical security findings; every `(role × endpoint)` negative test passes; zero card/payment fields confirmed. | Full security & authz matrix suite. |
| **T-502** | `server/` | `P0` | Run replica-set load & concurrency benchmarks against NFR targets (`NFR-006`–`NFR-011`, `NFR-017`) and verify Atlas index `explain()` plans + connection-pool behavior under Vercel concurrency. | `T-306`, `T-402` | `T-501`, `T-503` | Zero double bookings under peak load; zero collection scans on user-facing paths; cold-start & pool metrics recorded. | Load & concurrency benchmark report. |
| **T-503** | `client/` | `P0` | Run full cross-browser Playwright E2E suite against deployed `client/` + `server/` previews plus automated `axe-core` + manual keyboard/screen-reader WCAG 2.1 AA audit (`Q-015`). | `T-307`, `T-404` | `T-501`, `T-502` | `TC-020` passes on desktop & mobile viewports; zero WCAG 2.1 AA critical violations. | Playwright E2E + `axe-core` + manual keyboard/SR checklist. |
| **T-504** | `docs/ops` | `P0` | Finalize `docs/operations/` runbooks, external log drain & alerts (`5xx`, p95 latency, outbox backlog), Atlas backup/PITR restore drill into non-prod, and production launch checklist. | `T-501`, `T-502`, `T-503` | — | Successful restore drill recorded; rollback verified for `client/`, `server/`, and DB indexes; go-live sign-off obtained. | Restore drill + deployment rollback exercise. |

---

## 5. Open Question Gate Mapping (`TODO(Q-xxx)`)

Unblocked Phase 1 foundation work (`T-101`–`T-108`) can begin immediately once Phase 0 is approved (with `Q-018` deciding whether `twoFactor` / email verification ships in `T-106`/`T-108` or before launch). Dependent tasks below remain gated on product-owner answers in [scope-v1.md](product/scope-v1.md#8-open-questions):

| Open Question | Tasks Directly Blocked / Parameterized |
|---|---|
| `Q-001` (Cancellation rules) | `T-306`, `T-307` |
| `Q-002`, `Q-003` (Seat layout & 100-seat scope) | `T-203`, `T-302`, `T-303` |
| `Q-004`, `Q-014` (Fare model & receipts) | `T-204`, `T-301`, `T-305`, `T-307` |
| `Q-005`, `Q-019` (Calendars, segment vs whole-trip, trip disruption) | `T-205`, `T-302`, `T-304` |
| `Q-006`, `Q-007` (PNR format, ticket content, passenger fields) | `T-305`, `T-307` |
| `Q-008`, `Q-011` (Notification channels/provider, hold expiry) | `T-401` (and `held` transitions in `T-304`/`T-305`) |
| `Q-009`, `Q-015` (UI languages & WCAG audit) | `T-102` (final locales), `T-503` |
| `Q-010`, `Q-012`, `Q-013`, `Q-016`, `Q-018` (KPIs, RBAC matrix, retention, polling, MFA) | `T-402`, `T-403`, `T-303`, `T-106`/`T-108` |
