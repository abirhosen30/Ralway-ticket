# Security Architecture, Threat Model & QA Testing Strategy — Railway Ticket Booking System (v1)

> **Status:** Proposed for review · **Role:** Security Engineering & QA Architecture · **Last updated:** 2026-12-12
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [SRS (01-requirements.md)](01-requirements.md) · [Business Logic (02-business-logic.md)](02-business-logic.md) · [Architecture (03-architecture.md)](03-architecture.md) · [Database Design (04-database-design.md)](04-database-design.md) · [API Design (05-api-design.md)](05-api-design.md) · [UI/UX Design (06-ui-ux-design.md)](06-ui-ux-design.md) · [NFRs](architecture/non-functional-requirements.md) · [Data & Consistency](architecture/data-and-consistency.md) · [Decision Log](decisions/README.md)

> **Scope & Phase 0 notice:** This document covers the security architecture and testing strategy required for v1 (serving as the Phase 0 security and testing foundation referenced in [AGENTS.md](../AGENTS.md#10-security-requirements-must)). Per [AGENTS.md](../AGENTS.md#6-business-rule-non-invention-policy), unresolved policies remain tagged `TODO(Q-xxx)`. **No application code or test implementation is created in Phase 0.**

---

## 1. Security Baseline & Separate Client/Server Architecture Analysis

### 1.1 Standards & Benchmarks

- **Application baseline:** **OWASP ASVS Level 2** (`NFR-032`, [AGENTS.md](../AGENTS.md#10-security-requirements-must)).
- **API risk coverage:** **OWASP API Security Top 10 (2023)** (`API1`–`API10`).
- **Web & platform coverage:** **OWASP Top 10 (2021)** (`A01`–`A10`), **OWASP Password Storage Cheat Sheet** (Argon2id), and **OWASP Session Management / CSRF Cheat Sheets**.

### 1.2 Architectural Trust Boundaries (`ADR-0012`, `ADR-0013`)

Our system consists of **two independent `npm` applications** deployed as **two separate Vercel projects** (`client/` Next.js App Router and `server/` NestJS on Express) backed by **MongoDB Atlas** (`ADR-0009`, `ADR-012`):

```mermaid
flowchart TB
    Browser["Untrusted Browser\n(Passenger / Staff / Admin)"]

    subgraph TB1["Trust Boundary 1: client/ (Vercel Next.js Project)"]
        RSC["Next.js Server Components / BFF"]
        ClientUI["Client Components\n(better-auth/client + OpenAPI types)"]
    end

    subgraph TB2["Trust Boundary 2: server/ (Vercel NestJS Project)"]
        BA["Better Auth (/api/auth/*)\nArgon2id + MongoDB Adapter + JWT Plugin"]
        API["NestJS Modular Monolith (/api/v1/*)\nZod Boundary + App-Layer Authz + TXs"]
        Cron["Internal Job Endpoints\n(/api/v1/internal/jobs/*)"]
    end

    subgraph TB3["Trust Boundary 3: Data & External Services"]
        Atlas[("MongoDB Atlas (Replica Set)\nTLS + Least-Privilege User")]
        Rate[("Shared Serverless Rate-Limit Store\n(TBD Phase 1)")]
        Notify["Notification Provider\n(TBD Q-008)"]
    end

    Browser -->|"HTTPS (Same-Site /api/* Rewrite or Subdomain)"| RSC
    Browser -->|"HTTPS Cookie + Origin/CORS"| BA
    Browser -->|"HTTPS Cookie / Bearer JWT"| API
    RSC -->|"Server-to-Server + Cookie/JWT"| API
    BA -->|"TLS Pooled"| Atlas
    API -->|"TLS Pooled (ACID TX)"| Atlas
    API -->|"Counters"| Rate
    BA -->|"Auth Rate Limits"| Rate
    Cron -->|"cronAuth Bearer Secret"| API
    API -.->|"Async Outbox (Post-Commit)"| Notify
```

#### Key Security Implications of the Separate `client/` + `server/` Split

1. **Zero secrets or DB access in `client/`:** `client/` never receives MongoDB credentials, Better Auth signing secrets, or `cronAuth` secrets. All privileged data access goes through `server/` `/api/v1/*` or `/api/auth/*`.
2. **Cross-origin vs same-site cookie handling:** Because `client/` and `server/` deploy to separate Vercel projects:
   - **Production preferred:** Route `/api/*` via Next.js rewrite or host on same-site subdomains (`app.<domain>` + `api.<domain>` with Better Auth `crossSubDomainCookies`) so cookies remain first-party (`SameSite=Lax`).
   - **Separate origins (e.g., Vercel preview URLs):** Requires `SameSite=None; Secure; HttpOnly`, explicit `CORS` allowlist with `credentials: true` (never `*`), and Better Auth `trustedOrigins` enforcement.
3. **Stateless serverless execution (`ADR-0009`):** Vercel functions have no shared memory across instances. Rate limiting, session revocation, and booking concurrency locks **cannot** live in Node.js process memory; they must use MongoDB Atlas (transactions + partial unique indexes) and a shared serverless rate-limit store.
4. **No contract drift between separate projects:** `client/` generates TypeScript types from [openapi.yaml](openapi.yaml) and validates UI forms with aligned Zod rules, while `server/` remains the **sole authoritative enforcement boundary**.

---

## 2. Authentication & Authorization Security Requirements

### 2.1 Authentication (`ADR-0013` — Better Auth)

| Requirement | Standard / Control | OWASP Reference |
|---|---|---|
| **Password hashing** | Override Better Auth default `scrypt` with **Argon2id** (`argon2`) using OWASP-aligned parameters (`memoryCost >= 19 MiB`, `timeCost >= 2`, `parallelism = 1`, benchmarked in target runtime). | ASVS V2.4.1 / Password Storage CS |
| **Credential transport & storage** | Passwords accepted only over HTTPS, never logged, never echoed in responses, and stored only in `accounts.password` inside `server/`. | ASVS V2.1, V2.3 |
| **Session cookies** | Better Auth `session_token` stored in `httpOnly`, `Secure`, `SameSite` cookie backed by MongoDB `sessions`. | ASVS V3.2, V3.4 |
| **JWT support & cookie cache** | Better Auth `session.cookieCache` (`strategy: "jwt"`, short `maxAge`) + Better Auth `jwt` plugin (`/api/auth/token`, JWKS at `/api/auth/.well-known/jwks.json`) for stateless verification in Server Components/services. **Never store JWTs or session tokens in `localStorage` or `sessionStorage`.** | ASVS V3.5, API2 |
| **Session revocation** | Logout (`POST /api/auth/sign-out`), password reset (`Q-018`), role change (`PATCH /admin/users/{id}/role`), membership revocation, and account disablement (`POST /admin/users/{id}/disable`) must revoke active MongoDB `sessions` immediately. | ASVS V3.3 |
| **Anti-enumeration & rate limiting** | Login/sign-up/reset endpoints return generic failure messages and are protected by shared serverless rate limiting + exponential backoff/lockout policy. | ASVS V2.2.1, API2 |
| **Privileged MFA (`TODO(Q-018)`)** | Enable Better Auth `twoFactor` (TOTP) for `admin` and `operator` accounts before production launch unless risk is formally accepted. | ASVS V2.8 |
| **Email verification & reset (`TODO(Q-018)`)** | Time-limited hashed verification tokens in `verifications`; password reset invalidates all existing sessions. | ASVS V2.5 |

### 2.2 Authorization & Defense-in-Depth (OWASP API1 / API5)

1. **Deny by default:** Every `/api/v1/*` route requires authentication unless explicitly annotated public (`/health/*`, `/stations`, `GET /trips`, `GET /trips/{id}`, `GET /trips/{id}/seats`).
2. **Service-layer enforcement:** Role, ownership (`userId`), and operator scope (`operatorId`) are enforced in `server/` **application services**—never rely solely on Next.js UI hiding, client checks, or route-level annotations alone.
3. **BOLA / IDOR prevention (API1):**
   - `passenger` queries/mutations filter by `booking.userId === actor.userId` (or `profile.userId === actor.userId`).
   - Accessing another user's booking returns `404` or `403` consistently without leaking existence across tenants.
4. **Operator tenant isolation (`ADR-0006`):**
   - For `operator` staff, `operatorId` is **always resolved server-side from active `operator_memberships`** (`status: "active"`). Any `operatorId` supplied in request body or query by an `operator` user is ignored or rejected (`403`).

---

## 3. Role-Based Access Control (RBAC)

> Final permission details are subject to `TODO(Q-012)`. Negative automated tests are required for **every role/endpoint pair**.

| Capability / Endpoint Group | Public | `passenger` | `operator` | `admin` | `system` (`cronAuth`) |
|---|---|---|---|---|---|
| `GET /health/live`, `/health/ready` | Allow | Allow | Allow | Allow | Allow |
| `POST /api/auth/sign-up/email`, `sign-in/email` | Allow (RL) | Allow | Allow | Allow | N/A |
| `GET/PATCH /users/me`, `/passengers/me` | `401` | Own `userId` | Own `userId` | Own `userId` | `401` |
| `GET /stations`, `GET /trips*`, `GET /trips/{id}/seats` | Allow (no PII) | Allow | Allow | Allow | Allow |
| `POST /bookings` | `401` | Own `userId` | `TODO(Q-012)` | `TODO(Q-012)` | `401` |
| `GET /bookings`, `GET /bookings/{id}` | `401` | Own `userId` | Own `operatorId` | Global | `401` |
| `POST /bookings/{id}/cancel` | `401` | Own (`Q-001`) | Own `operatorId` (`Q-001`, `Q-012`) | Global (`Q-001`, `Q-012`) | `401` |
| `GET /staff/trips` & Catalog/Schedule CRUD + `/archive` | `401` | `403` | Own `operatorId` | Global (`operatorId` explicit) | `401` |
| `GET /reports/bookings-summary` | `401` | `403` | Own `operatorId` | Global | `401` |
| `/admin/operators*`, `/admin/users*` | `401` | `403` | `403` | Allow (audited) | `401` |
| `GET /admin/audit-events` | `401` | `403` | `TBD (Q-012)` | Allow | `401` |
| `POST /internal/jobs/*` | `401` | `403` | `403` | `403` | Allow |

**Privilege-escalation safeguards (`FR-011`):**
- Self-registration (`/api/auth/sign-up/email`) hardcodes `role = "passenger"` on the server.
- `PATCH /api/v1/admin/users/{userId}/role` enforces last-admin protection (`422 LAST_ADMIN_PROTECTED`, `TODO(Q-012)`), revokes active Better Auth sessions, and writes an immutable `audit_events` record.

---

## 4. API Security & Input Validation

1. **Mass assignment & strict schema parsing (OWASP API3):** All request bodies pass through Zod schemas with `additionalProperties: false` / unknown-field stripping at the controller boundary before reaching application services or Mongoose.
2. **NoSQL injection prevention (OWASP A03):**
   - Never pass raw user objects or `req.query`/`req.body` directly into Mongoose filters or updates.
   - Reject any object key beginning with `$` or containing `.` (`400 UNSAFE_QUERY_KEY`).
   - Reject user-supplied regex; `search` filters use escaped, prefix-anchored queries (`^prefix`).
   - Enforce strict allowlists for sortable and filterable query parameters and `limit <= 100` + `maxTimeMS` on reporting/admin queries (OWASP API4).
3. **CSRF & CORS:**
   - CORS allows only explicit origins (`CLIENT_ORIGIN` allowlist) with `credentials: true` — never `*`.
   - State-changing cookie-authenticated requests verify `Origin` / `Referer` against Better Auth `trustedOrigins` and enforce `SameSite` cookie attributes (`Lax` same-site, `None; Secure` only when cross-origin HTTPS is explicitly required).
4. **Security headers (`client/` and `server/`):**
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
   - `Content-Security-Policy` (restrict scripts, disable `unsafe-eval` in prod, `frame-ancestors 'none'`)
   - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (minimal browser capabilities).
5. **Error & log hygiene (OWASP A09):**
   - RFC 7807 Problem Details only; never expose stack traces, Mongoose validation internals, or database hostnames.
   - Structured JSON logs include `correlationId`, route, status, duration, and pseudonymous IDs—**never passwords, cookies, JWTs, secrets, or passenger PII**.
6. **Least-privilege DB & secrets:**
   - MongoDB Atlas uses a dedicated least-privilege application user (never Atlas project admin). Application code has no `update`/`delete` paths on `audit_events`.
   - Zero secrets in `.env` commits or default fallbacks (`process.env` validated once at startup via Zod).

---

## 5. Payment Security (V1 Scope Exclusion & Tamper-Proof Financial Readiness)

Per [ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md), [AGENTS.md](../AGENTS.md#3-product-baseline), and [04-database-design.md](04-database-design.md#45-booking--payment-consistency-v1-no-payment-model):

1. **Zero PCI-DSS / Payment Gateway Scope in v1:**
   - No `/payments`, `/refunds`, or webhook endpoints exist in v1.
   - No credit/debit card numbers, CVV, mobile-wallet tokens, or payment gateway secrets may be collected, logged, or modeled in MongoDB schemas or OpenAPI contracts.
2. **Integrity of Fare & Booking Totals (`INV-005`, `INV-010`):**
   - Even without online payment collection, `server/` **never trusts client-submitted prices or totals**. `totalPoisha` and `booking_passengers[].farePoisha` are computed server-side inside the booking transaction from authoritative `fares` (`TODO(Q-004)`) and stored as integer `poisha` (`BDT`, never floats).
   - `POST /api/v1/bookings` returns `paymentRequired: false`, and `POST /api/v1/bookings/{id}/cancel` returns `refundIssued: false` with a mandatory no-refund notice.
3. **Future v2 Extension Guardrail:** Adding online payments later requires a new ADR, dedicated `payments` module/collection, webhook signature verification, and PCI/local-gateway security review—without mutating v1 booking snapshots.

---

## 6. Seat Reservation Concurrency Risks & Double-Booking Prevention

### 6.1 Identified Concurrency Risks

| Risk ID | Concurrency Failure Mode | Impact without Mitigation |
|---|---|---|
| **CR-01** | **Simultaneous booking (TOCTOU race):** Two passengers see Seat `KA-12` available on `GET /trips/{id}/seats` and submit `POST /bookings` at the exact same millisecond across separate Vercel function instances. | Both pass application `find()` checks and double-sell the same seat. |
| **CR-02** | **Partial multi-seat overlap:** Request A requests `[S1, S2]`; Request B concurrently requests `[S2, S3]`. | Without atomic rollback, Request B could reserve `S3` while failing on `S2`, leaving orphaned allocations. |
| **CR-03** | **Overlapping route segments (`Q-005`):** Booking A books `Stop 0 → Stop 2`; Booking B concurrently books `Stop 1 → Stop 3` on the same seat. | Naive unique index `(tripId, seatId, fromStop, toStop)` fails to detect the overlap on leg `1 → 2`. |
| **CR-04** | **Network drop & client retry:** Server commits booking, response times out on mobile network, client retries `POST /bookings`. | Passenger receives two separate bookings and loses two seats. |
| **CR-05** | **Hold expiry vs confirmation race (`Q-011`):** Cron job expires a `held` booking at the same moment the user submits `/confirm`. | Split-brain state (`Confirmed` booking with `Released` seat allocation). |
| **CR-06** | **Transient MongoDB replica-set write conflict / primary step-down:** `TransientTransactionError` or `UnknownTransactionCommitResult`. | Partial commit or duplicate booking on blind retry. |

### 6.2 Multi-Layer Double-Booking Prevention Architecture

1. **Advisory reads only:** `GET /api/v1/trips` and `GET /api/v1/trips/{id}/seats` never lock inventory and always label results advisory.
2. **Single MongoDB ACID Multi-Document Transaction (`ADR-0004`):** `bookings` + `booking_passengers` + `seat_allocations` + `audit_events` + `notification_outbox` + `idempotency_keys` execute using one `ClientSession` transaction.
3. **Storage-Engine Multikey Partial Unique Index ([04-database-design.md](04-database-design.md#42-seat-inventory-per-journey--route-segment-seat_allocations)):**
   - Index on `seat_allocations`: `{ tripId: 1, seatId: 1, legIndexes: 1 }` with `unique: true` and `partialFilterExpression: { status: { $in: ["held", "active"] } }`.
   - Eliminates **CR-01**, **CR-02**, and **CR-03** at the database engine level across arbitrary stateless Vercel instances. Any `E11000` aborts the entire transaction atomically and maps to `409 Conflict` (`INVENTORY_SEAT_ALREADY_ALLOCATED`).
4. **Scoped Idempotency Gate:** `idempotency_keys` enforces unique `{ actorId: 1, operation: 1, key: 1 }` with SHA-256 request payload hashing:
   - Identical retry replays stored `responseStatus` + `responseBody` (**CR-04**).
   - Altered payload with same key fails with `409 IDEMPOTENCY_PAYLOAD_MISMATCH`.
5. **Atomic Cancellation & Conditional Hold Expiry:**
   - Cancellation atomically sets `bookings.status = "cancelled"` and releases `seat_allocations.status = "released"` (removing them from the partial unique index filter).
   - If holds exist (`Q-011`), expiry uses bounded per-booking transactions checking `status: "held"` and `expiresAtUtc <= nowUtc`, while `/confirm` filters `status: "held"` and `expiresAtUtc > nowUtc` (**CR-05**).
6. **Bounded Transaction Retries:** Safely retries `TransientTransactionError` and verifies `UnknownTransactionCommitResult` via `idempotency_keys` (**CR-06**); fails closed with `503` if unrecoverable.

---

## 7. Threat Model & Risk Assessment (STRIDE)

| ID | Threat (STRIDE) | Attack Vector & Target | Likelihood | Impact | OWASP | Mitigations & Controls |
|---|---|---|---|---|---|---|
| **R-001** | **Double booking / Race condition** (Tampering) | Concurrent `POST /bookings` exploiting advisory read window across Vercel instances | High | Critical | API6 | MongoDB ACID transaction + multikey partial unique index `{ tripId, seatId, legIndexes }` (`E11000` → `409`) + `Idempotency-Key`. |
| **R-002** | **Cross-operator data leak / IDOR** (Info Disclosure / EoP) | `operator` or `passenger` tampers with `bookingId` or `operatorId` in body/query | Medium | Critical | API1, API5 | Server-side service-layer ownership & `operator_memberships` lookup; ignore client `operatorId` for staff; automated negative matrix tests. |
| **R-003** | **Session/token theft via XSS** (Spoofing) | Script injection reads token from browser storage | Medium | High | API2, A03 | `httpOnly`, `Secure`, `SameSite` Better Auth cookies; strict CSP; **zero tokens in `localStorage`/`sessionStorage`**. |
| **R-004** | **Cross-site request forgery** (Tampering) | Malicious third-party site triggers `POST /bookings` or `/cancel` using victim's cookie | Medium | High | A01 | `SameSite` cookie policy + Better Auth `trustedOrigins` + `Origin`/`Referer` validation + explicit CORS allowlist. |
| **R-005** | **Credential stuffing & enumeration** (Spoofing / Info Disclosure) | Automated brute force on `/api/auth/sign-in/email` or `sign-up` | High | High | API2, API4 | Shared serverless rate limiting (`429`), generic error messages, Argon2id slow hashing, privileged MFA (`Q-018`). |
| **R-006** | **NoSQL injection & mass assignment** (Tampering) | Payload contains `$ne`, `$where`, dotted keys, `role: "admin"`, or `totalPoisha: 0` | Medium | Critical | A03, API3 | Zod `additionalProperties: false` stripping, `$`/`.` key rejection, server-derived roles & fares, never passing raw request objects to Mongoose. |
| **R-007** | **Vercel dynamic egress to Atlas** (Infra) | Dynamic serverless IPs prevent static IP allowlisting on Atlas (`ADR-0009`) | Medium | High | A05 | Mandatory TLS, least-privilege DB credentials per environment, strong Vercel secret management, Atlas anomaly monitoring; revisit if compliance requires static egress. |
| **R-008** | **Unbounded search/report DoS** (DoS) | Large `limit`, unindexed regex, or wide date-range reports exhaust serverless timeout / Atlas CPU | Medium | Medium | API4 | Max `limit: 100`, prefix-only search, mandatory bounded date ranges on reports, `maxTimeMS`, indexed queries only. |
| **R-009** | **Stale session after privilege revocation** (EoP) | Disabled staff member continues using cached JWT/cookie | Low | High | API2 | Role change, membership revoke, and user disablement revoke MongoDB `sessions`; short `cookieCache` `maxAge`; critical mutations recheck active status. |
| **R-010** | **Audit log tampering or PII leakage** (Repudiation / Info Disclosure) | App code modifies `audit_events` or logs passenger PII/tokens | Low | High | A09 | Append-only `audit_events` repository (no update/delete methods), redacted JSON logs, least-privilege DB role. |
| **R-011** | **Unauthenticated internal cron trigger** (EoP) | Attacker invokes `/api/v1/internal/jobs/*` directly | Low | Medium | API5 | Dedicated `cronAuth` bearer secret verification; fail closed (`401`/`403`) on missing/invalid secret. |
| **R-012** | **OpenAPI / Client contract drift** (Integrity) | `server/` changes schema without regenerating `client/` types, causing broken validation | Medium | Medium | API9 | CI gate checking `openapi.yaml` and `client/` generated types are synchronized on every PR. |

---

## 8. Multi-Layer Testing Strategy (`AGENTS.md` §11, `ADR-0012`)

> `server/` and `client/` maintain independent test suites via `npm` scripts, unified by CI quality gates. **Repository, transaction, and index behavior must run against a real MongoDB replica set—never mocked.**

| Layer | Location & Tooling | Scope & Rules |
|---|---|---|
| **1. Unit Tests (`server/`)** | `server/` · Jest (`*.spec.ts`) | Pure `domain/` entities, value objects (`Money` integer `poisha`, `Asia/Dhaka` date conversion, `legIndexes` calculation), domain invariants (`INV-001`–`INV-010`), and policy guards (`domain/` has zero NestJS/Mongoose imports). |
| **2. Unit Tests (`client/`)** | `client/` · Vitest + React Testing Library | Zod form schemas, `Intl` BDT/Dhaka formatters, `InteractiveSeatMap` keyboard/ARIA behavior, `ProblemAlert` RFC 7807 field mapping, and `Idempotency-Key` retry state. |
| **3. Integration & Concurrency Tests (`server/`)** | `server/` · Jest + **Real MongoDB Replica Set** (Docker `rs0` in local/CI) | Multi-document ACID transactions (`bookings` + `seat_allocations` + `audit_events` + `notification_outbox` + `idempotency_keys`), partial unique index `E11000` conflicts, `Promise.all` parallel booking races, optimistic concurrency `version` conflicts, and outbox `findOneAndUpdate` claiming. |
| **4. API & Contract Tests (`server/` + `client/`)** | `server/` · Supertest + OpenAPI validator; `client/` · OpenAPI codegen check | Request/response conformance against [openapi.yaml](openapi.yaml), RFC 7807 error shapes, status codes (`400`/`401`/`403`/`404`/`409`/`422`/`429`/`503`), pagination bounds, and CI diff check proving `client/` generated types match `server/` OpenAPI output. |
| **5. Security & Authorization Matrix Tests** | `server/` · Jest + Supertest | Exhaustive positive & negative matrix across all `(role × endpoint)` pairs, IDOR ownership, cross-operator isolation, `$`/`.` NoSQL injection, unknown-field stripping, Better Auth Argon2id & cookie flags (`HttpOnly`, `Secure`, `SameSite`), session revocation, rate-limit `429`, and `cronAuth`. |
| **6. End-to-End & Accessibility Tests** | Root/E2E · Playwright (`client/` + `server/` + Atlas/Docker RS) | Real browser cookies (`cookieAuth`) across separate `client/` and `server/` origins: passenger register → search → seat select → book → cancel (no-refund notice); staff create/publish trip → passenger sees it; and automated **axe-core** WCAG 2.1 AA + keyboard-only checks. |

### CI & Release Quality Gates

1. **Every PR (`server/` & `client/`):** ESLint (including module-boundary & no-`console.log` rules), `tsc --noEmit` (`strict: true`), unit tests, OpenAPI sync check, secret scanning, and `npm audit` dependency check.
2. **Merge / Integration Gate:** Real MongoDB replica-set integration, concurrency, and security matrix suites pass with zero skipped or weakened assertions.
3. **Pre-release Gate:** Full Playwright E2E suite (separate `client/` + `server/` build) + accessibility audit + backup/restore drill (before production launch).

---

## 9. Critical Test Cases & Acceptance Criteria

| ID | Category | Test Scenario | Acceptance Criteria (Given / When / Then) |
|---|---|---|---|
| **TC-001** | **Concurrency** | Simultaneous booking of same seat across concurrent requests | **Given** seat `S1` on bookable trip `T1` is available, **when** 10 concurrent `POST /api/v1/bookings` requests claim `S1` against a real MongoDB replica set, **then** exactly **1** returns `201 Created` with `1` active allocation and `1` booking, and **9** abort cleanly returning `409 Conflict` (`INVENTORY_SEAT_ALREADY_ALLOCATED`) with zero orphan `bookings`, `booking_passengers`, `audit_events`, or `notification_outbox` rows. |
| **TC-002** | **Concurrency** | Multi-seat partial overlap (`[S1, S2]` vs `[S2, S3]`) | **Given** `S1`, `S2`, `S3` are available, **when** Booking A (`[S1, S2]`) commits first and Booking B (`[S2, S3]`) hits `E11000` on `S2`, **then** Booking B rolls back **entirely** (`S3` remains unallocated and available). |
| **TC-003** | **Concurrency (`Q-005`)** | Overlapping vs non-overlapping segment booking | **Given** `legIndexes` partial unique index, **when** segment `0→2` (`legIndexes: [0,1]`) is active and a concurrent request books `1→3` (`[1,2]`), **then** it aborts with `409`; **when** segment `0→1` (`[0]`) is active and a request books `1→2` (`[1]`), **then** both commit safely (if segment booking is enabled under `Q-005`). |
| **TC-004** | **Idempotency** | Network retry with same `Idempotency-Key` & payload | **Given** a committed `POST /api/v1/bookings` for `(actorId, key)`, **when** retried with identical payload and `Idempotency-Key`, **then** server replays the exact original `201` response and creates zero duplicate bookings or allocations. |
| **TC-005** | **Idempotency** | `Idempotency-Key` reuse with altered payload | **Given** an existing key for `seatIds: [S1]`, **when** re-sent with `seatIds: [S2]`, **then** server rejects with `409 IDEMPOTENCY_PAYLOAD_MISMATCH` without modifying inventory. |
| **TC-006** | **Atomicity** | Cancellation releases seats & notifies no refund | **Given** a confirmed booking with active allocations, **when** authorized `POST /api/v1/bookings/{id}/cancel` succeeds, **then** status becomes `cancelled`, allocations become `released`, `audit_events` + `notification_outbox` commit, `refundIssued: false` is returned, and another user can immediately book those seats. |
| **TC-007** | **RBAC / Tenancy** | Cross-operator isolation & `operatorId` tampering | **Given** `operator` A (`operatorId: O1`) and trip/station belonging to `O2`, **when** `operator` A queries or mutates `O2`'s resource or sends `operatorId: O2` in request body, **then** server ignores client `operatorId` and returns `403`/`404`. |
| **TC-008** | **IDOR (API1)** | Passenger attempts to view or cancel another passenger's booking | **Given** booking `B1` owned by Passenger 1, **when** Passenger 2 calls `GET /bookings/{B1}` or `POST /bookings/{B1}/cancel`, **then** server returns `403`/`404` and leaves `B1` unaltered. |
| **TC-009** | **Auth / Revocation** | Session invalidation on logout, role change, or disablement | **Given** an active Better Auth `session_token` cookie, **when** admin disables the user or changes their role (or user logs out), **then** subsequent requests using that cookie or cached session fail with `401 AUTH_SESSION_INVALID`. |
| **TC-010** | **Auth / Security** | Argon2id hashing, cookie flags & privileged MFA (`Q-018`) | **Given** user sign-up and sign-in, **then** `accounts.password` begins with `$argon2id$`, response `Set-Cookie` sets `HttpOnly`, `Secure` (prod), `SameSite`, no tokens appear in `localStorage`/`sessionStorage` or logs, and login failure returns a generic error. |
| **TC-011** | **Privilege Escalation** | Self-registration role tampering & last-admin guard | **Given** `POST /api/auth/sign-up/email` with `role: "admin"`, **then** created user is strictly `passenger` (or rejected); **given** 1 active admin, **when** `PATCH /admin/users/{id}/role` attempts demotion, **then** server rejects with `422 LAST_ADMIN_PROTECTED`. |
| **TC-012** | **Input Safety** | NoSQL injection (`$` / `.`) & mass assignment | **Given** `GET /trips?serviceDateDhaka[$ne]=1` or `POST /bookings` with `{ totalPoisha: 0, paymentStatus: "paid" }`, **then** server rejects `$`/`.` keys (`400`) and strips/rejects unknown fields (`400`/`422`), computing authoritative values server-side. |
| **TC-013** | **CORS / CSRF** | Cross-origin request from untrusted origin | **Given** a request with `Origin: https://evil.example` and session cookie, **then** CORS rejects preflight/headers and Better Auth `trustedOrigins` blocks state-changing requests (`403`). |
| **TC-014** | **Rate Limiting** | Abuse burst on `/api/auth/sign-in/email` & `POST /bookings` | **Given** requests exceeding configured threshold across multiple instances via shared store, **then** server returns `429 RATE_LIMIT_EXCEEDED` with `Retry-After` header. |
| **TC-015** | **Data / Snapshots** | Catalog edit/archive after booking confirmation | **Given** confirmed booking `B1` on Train `701`, **when** staff updates train name or archives station/route, **then** `B1` continues returning original snapshotted station codes, train name, and `totalPoisha`. |
| **TC-016** | **Time & Money** | `Asia/Dhaka` midnight boundary & integer `poisha` | **Given** a trip departing at `00:15` `Asia/Dhaka` (`18:15` UTC previous day), **when** searching `serviceDateDhaka` for that Dhaka date, **then** trip is returned accurately; all `poisha` totals are verified integers (`Number.isInteger`). |
| **TC-017** | **Outbox Isolation** | Notification provider outage during booking | **Given** simulated 5xx/timeout from notification provider, **when** `POST /bookings` commits, **then** booking returns `201 Created` immediately and `notification_outbox` retries idempotently via `/internal/jobs/notifications/dispatch`. |
| **TC-018** | **Internal Jobs** | Unauthenticated call to `/internal/jobs/*` | **Given** missing or invalid `cronAuth` header, **when** calling `/api/v1/internal/jobs/notifications/dispatch`, **then** server returns `401`/`403` and processes zero rows. |
| **TC-019** | **No Payments v1** | Verification of v1 payment exclusion | **Given** OpenAPI schema and MongoDB collections, **then** zero payment/refund routes or card/PAN/CVV fields exist and `paymentRequired === false` / `refundIssued === false`. |
| **TC-020** | **E2E & A11y** | End-to-end separate `client/` + `server/` passenger & staff journeys | **Given** running `client/` and `server/` with Better Auth cookies, **when** Playwright executes staff publish → passenger search → keyboard-only seat selection → book → cancel, **then** all assertions pass with zero `axe-core` WCAG 2.1 AA violations. |

---

## 10. Open Security & QA Dependencies (`TODO(Q-xxx)`)

- **`Q-001`, `Q-012`:** Exact cancellation eligibility rules and final `operator`/`admin` permission matrix (needed to finalize negative authorization matrix tests and last-admin rules).
- **`Q-005`, `Q-011`:** Whole-trip vs segment booking and temporary hold/expiry policy (determines `legIndexes` and hold-expiry race test cases).
- **`Q-013`:** Retention/TTL rules for `audit_events`, `idempotency_keys`, and PII deletion workflows.
- **`Q-015`, `Q-018`:** Confirmation of WCAG 2.1 AA external audit scope and mandatory `operator`/`admin` TOTP MFA + email verification for v1 launch.
- **Phase 1 Ops Choice ([03-architecture.md](03-architecture.md#8-approval--open-decisions-before-finalizing)):** Select the serverless-compatible shared rate-limit store (e.g., managed Redis vs MongoDB-backed limiter) and confirm same-site `/api/*` rewrite vs subdomain cookie topology for Vercel preview/production.
