# Software Requirements Specification (SRS) — Railway Ticket Booking System (v1)

> **Status:** Draft for approval · **Role:** Business Analysis / Product · **Last updated:** 2026-12-12
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [Vision](product/vision.md) · [V1 Scope](product/scope-v1.md) · [Glossary](product/glossary.md) · [NFRs](architecture/non-functional-requirements.md) · [Decision Log](decisions/README.md)

---

## 1. Problem, Objectives, and Stakeholders

### 1.1 Problem statement
Booking railway travel requires strict consistency across finite seat inventory, train schedules, passenger records, and operational controls. In a manual or demo-grade system, concurrent requests cause double-booked seats, unclear permissions expose operator or passenger data, catalog edits corrupt historical bookings, and missing audit trails prevent accountability.

This system provides a production-minded web booking platform for a **single railway operator in Bangladesh** in v1, built with an operator-ready data and access-control model so multi-operator support can be added later without a rewrite.

### 1.2 Objectives and success measures

| Objective area | Core objectives | Key success measures ([vision.md](product/vision.md#8-success-measures)) |
|---|---|---|
| **Booking integrity** | Guarantee zero double-booked seats under concurrent requests using transactional allocation and database uniqueness constraints. | `SM-001`: Zero confirmed double allocations in concurrency tests and production monitoring. |
| **Passenger self-service** | Enable passengers to register, search trips, view seat maps, book atomically, view history, and cancel eligible bookings via an accessible web UI. | `SM-002`, `SM-003`, `SM-008` (WCAG 2.1 AA proposed). |
| **Operational control** | Enable operator staff to manage stations, routes, stops, trains, coaches, seats, fares, schedules, bookings, and scoped reports. | Operational workflow completeness; strict operator isolation. |
| **Security & oversight** | Enforce deny-by-default server-side RBAC, operator scoping, PII minimization, and immutable audit trails. | `SM-007`: Zero critical/high findings; negative authz tests pass for every role/endpoint pair. |
| **Operability** | Deploy cleanly on Vercel + MongoDB Atlas with structured logs, health checks, metrics, alerts, and tested backups/restores. | `SM-004`–`SM-006`, `SM-009`, `SM-010` (numeric latency/uptime targets pending approval). |

### 1.3 Stakeholders

| Stakeholder | Primary interest | Current owner |
|---|---|---|
| **Project owner** | Scope sign-off, business-rule decisions, Phase 1 approval | `TBD` |
| **Product owner** | Functional requirements, acceptance criteria, resolving `Q-xxx` items | `TBD` |
| **Railway operations** | Network catalog, schedules, seat layout, fares, booking operations, KPIs | `TBD` |
| **Passengers** | Trustworthy availability, simple booking/cancellation, accessibility, privacy | End users |
| **Engineering** | Architecture, modular boundaries, transactional safety, automated tests | `TBD` |
| **Security** | Threat modeling, OWASP ASVS Level 2 controls, auth, audit, PII protection | `TBD` |
| **Legal / compliance** | Bangladesh privacy, retention, consent, consumer terms, tax/invoice rules | `TBD` |

---

## 2. User Roles and Permissions

### 2.1 Actor definitions

| Role / Actor | Description | Tenancy scope |
|---|---|---|
| **Public (Unauthenticated)** | Unauthenticated visitor browsing schedules/fares or registering/logging in. | Public catalog view (no PII) |
| **`passenger`** | Self-service account holder who searches trips, books seats, views own history, cancels own eligible bookings, and manages own profile. | Self (`userId`) |
| **`operator`** | Railway staff member associated with one `Operator` via `operator_memberships`. Manages catalog, schedules, fares, bookings, and reports for that operator. | Single assigned operator (`operatorId`) |
| **`admin`** | Platform-level administrator managing users, roles, operators, global config, and audit records. | Platform-wide (all actions audited) |
| **`system`** | Background/scheduled worker (e.g., notification outbox delivery, scheduled maintenance). | Internal authenticated job |

### 2.2 Provisional permission matrix

> **Important:** Exact permissions require approval under `TODO(Q-012)`. Cells marked `TBD` must not be assumed or implemented without sign-off.

| Capability | Public | `passenger` | `operator` | `admin` |
|---|---|---|---|---|
| Search schedules and fares | Yes | Yes | Yes | Yes |
| Register / log in / log out | Register & log in | Yes | Yes (staff account) | Yes |
| View / update own profile | No | Own | Own | Own |
| View seat map (advisory availability) | `TODO(Q-012)` (view only?) | Yes | Operator scope | Global |
| Create booking | No | Own | `TBD (Q-012)` (on behalf?) | `TBD (Q-012)` |
| View bookings | No | Own | Operator scope | Global |
| Cancel booking | No | Own (`TODO(Q-001)`) | Operator scope (`TODO(Q-001, Q-012)`) | Global (`TODO(Q-001, Q-012)`) |
| Manage catalog (stations, routes, trains, coaches, seats, fares) | No | No | Operator scope | Global |
| Manage schedules / bookable trips | No | No | Operator scope | Global |
| View operational reports | No | No | Operator scope (`TODO(Q-010)`) | Global (`TODO(Q-010)`) |
| Manage users, roles, and operators | No | No | No | Yes |
| View immutable audit records | No | No | `TBD (Q-012)` | Yes |

### 2.3 Mandatory authorization rules
1. **Deny by default:** Every non-public endpoint requires a valid Better Auth session or verified JWT and explicit permission evaluation.
2. **Service-layer enforcement:** Role, object-level ownership (`userId`), and operator scope (`operatorId`) are enforced in the application/service layer—never rely solely on UI visibility or route-level guards.
3. **Cross-operator isolation:** An `operator` user must never read or mutate another operator's records, and client-supplied `operatorId` values must never be trusted over authenticated membership claims.
4. **Privilege-escalation protection:** Preventing removal/demotion of the last `admin` is required (`TODO(Q-012)` for exact rule). MFA for `operator` and `admin` is required before launch unless risk is formally accepted (`TODO(Q-018)`).

---

## 3. Functional Requirements

Requirements trace to [scope-v1.md](product/scope-v1.md#5-functional-requirements). Items marked `TODO(Q-xxx)` are intentionally blocked from detailed rule encoding until answered.

| ID | Requirement | Actors | Core capabilities & constraints | Blocking questions |
|---|---|---|---|---|
| **FR-001** | **Accounts & authentication** | `passenger`, `operator`, `admin` | Better Auth email + password registration/login; Argon2id hashing; signed `httpOnly`/`Secure`/`SameSite` session cookies backed by MongoDB `sessions` plus Better Auth `jwt` plugin / cookie cache; logout & privilege revocation; profile view/update; rate-limited endpoints; generic auth errors. | `Q-009`, `Q-018` (email verification, password reset, MFA) |
| **FR-002** | **Authorization & operator scoping** | All authenticated roles | Explicit public endpoint allowlist; server-side RBAC + IDOR ownership checks + `operatorId` scoping; audited admin actions; positive/negative tests per role/endpoint pair. | `Q-012` |
| **FR-003** | **Catalog & schedule management** | `operator`, `admin` | Create, update, archive (never hard-delete referenced records), and list stations, routes, route stops, trains, coaches, seats, fares, and scheduled trips; validate structural integrity; audit all changes. | `Q-002`, `Q-003`, `Q-004`, `Q-005`, `Q-012` |
| **FR-004** | **Journey search** | Public, `passenger`, `operator`, `admin` | Search trips by origin, destination, and travel date (`Asia/Dhaka` context); return trip times, advisory availability summary, and fare (when defined); paginated, indexed, zero PII. | `Q-004`, `Q-005`, `Q-016` |
| **FR-005** | **Seat / berth selection** | `passenger`, `operator`, `admin` | Render trip seat/berth layout and current active allocations; capacity of **100 seats per train** modeled as data (never hardcoded); clear state distinctions; WCAG keyboard/AT accessibility. | `Q-002`, `Q-003`, `Q-016` |
| **FR-006** | **Create booking** | `passenger` (`operator`/`admin` `TBD`) | Authenticated, authorized, schema-validated, idempotent (`Idempotency-Key`); atomic MongoDB transaction writing booking, passengers, active `seat_allocations`, `audit_events`, `notification_outbox`, and idempotency completion; returns unique booking reference; snapshots trip/route/fare/passenger data; no payment. | `Q-004`, `Q-006`, `Q-007`, `Q-011` |
| **FR-007** | **Cancel booking** | `passenger` (own), `operator`/`admin` (`TBD`) | Authenticated, authorized, idempotent (`Idempotency-Key`); atomic transaction marking booking cancelled, releasing active `seat_allocations`, writing `audit_events` + `notification_outbox`; explicitly communicates **no monetary refund in v1**. | `Q-001`, `Q-012` |
| **FR-008** | **Transactional notifications** | `system` | Outbox-driven asynchronous, retryable, idempotent delivery for booking/cancellation events; provider failures never roll back bookings; no PII/secrets in logs. | `Q-008` |
| **FR-009** | **Reporting & analytics** | `operator`, `admin` | Bounded, paginated/precomputed operational reports (bookings, occupancy, cancellations) scoped by `operatorId` for staff and global for admin; isolated from booking-path latency. | `Q-010`, `Q-012` |
| **FR-010** | **Audit trail** | `system`, `admin` | Append-only, immutable records (actor, action, entity, UTC timestamp, correlation ID, redacted summary) for booking states, catalog changes, and privileged/auth actions; queryable by `admin`. | `Q-012`, `Q-013` |
| **FR-011** | **Administration** | `admin` | List, invite/provision, disable, and assign roles to users; create/manage `Operator` records; last-admin protection; audited changes. | `Q-012`, `Q-018` |

---

## 4. Non-Functional Requirements

Full specifications and verification plans live in [non-functional-requirements.md](architecture/non-functional-requirements.md). Summary targets for v1:

| Category | IDs | Requirements & targets | Status |
|---|---|---|---|
| **Consistency & integrity** | `NFR-017`–`NFR-023` | **Zero double booking** (partial unique index + transactional recheck); atomic booking & cancellation; idempotent write replay; append-only audit; strict `operatorId` isolation; immutable booking snapshots. | **Required** |
| **Security & privacy** | `NFR-024`–`NFR-036` | OWASP ASVS Level 2 target (proposed); Better Auth with Argon2id, `httpOnly` session cookies + JWT plugin; NoSQL injection & mass-assignment defense; TLS/HSTS & security headers; Atlas encryption + least-privilege DB user; zero PII in logs; zero card data; privileged MFA (`TBD`). | Required / Proposed |
| **Availability & reliability** | `NFR-001`–`NFR-005` | 99.5% monthly availability (proposed); Atlas replica set failover; fail-closed booking on DB outage (never partial success); rollback-capable deployments; tested backup/restore (`RPO`/`RTO` `TBD`). | Proposed / `TBD` |
| **Performance** | `NFR-006`–`NFR-011` | Server-side p95 targets (proposed): Search ≤ 500 ms, Seat map ≤ 400 ms, Booking ≤ 1,000 ms, Cancellation ≤ 800 ms; bounded reporting queries; cold-start monitoring on Vercel. | Proposed |
| **Scalability & capacity** | `NFR-012`–`NFR-016` | 100 seats per train modeled as data (`Accepted`); stateless horizontal scaling; no in-memory locks/sessions; reporting isolated from transactional workload; traffic targets `TBD`. | Accepted / Proposed / `TBD` |
| **Accessibility & localization** | `NFR-037`–`NFR-042` | WCAG 2.1 AA for passenger journey (proposed); full keyboard & screen-reader support; responsive web UI; externalized strings (`i18n`-ready); Bengali/English requirement `TBD (Q-009)`. | Proposed / `TBD` |
| **Observability & maintainability** | `NFR-043`–`NFR-063` | Structured JSON logs with correlation IDs; liveness/readiness checks; strict TypeScript; OpenAPI-first codegen + Zod validation; CI gates (lint, typecheck, replica-set concurrency tests, secret scan). | Required / Proposed |

---

## 5. Business Rules and Constraints

### 5.1 Settled rules & technical constraints (do not violate)
1. **Market, currency, and time:** Market is **Bangladesh**. Currency is **BDT**, stored strictly as integer **poisha** (never floats). Instants are stored in **UTC**; UI display and schedule definitions use **Asia/Dhaka** (UTC+6, no DST).
2. **No payments or refunds in v1:** Bookings confirm without payment processing. Cancellations release seats without monetary refund. No payment gateway or card-data fields may exist in v1.
3. **Train capacity:** V1 assumes **100 seats per train**, modeled as data (never hardcoded as `100` in business logic).
4. **Authoritative booking & concurrency:** Search availability is advisory only. Booking creation revalidates trip/seat state and reserves seats inside a single MongoDB multi-document transaction protected by a partial unique index on active `seat_allocations`.
5. **No external I/O in transactions:** Notification delivery must happen asynchronously via `notification_outbox` after commit.
6. **Data lifecycle & snapshots:** Referenced catalog records are archived, never hard-deleted. Bookings snapshot relevant trip, route, fare, and passenger fields at booking time.
7. **Serverless & stack constraints:** Separate `client/` (`Next.js`) and `server/` (`NestJS` on Express) projects (`npm`) run on Vercel; database is MongoDB Atlas (replica set). No WebSockets, no in-memory session/lock state, no local filesystem persistence, and connection pooling/reuse is mandatory.
8. **Identifiers & contracts:** Domain `_id` values are application-generated **UUIDv7** strings (never exposed as public booking references). REST endpoints live under `/api/v1` using RFC 7807 Problem Details errors, Zod validation, and OpenAPI-first generated `client/` types.

### 5.2 Unresolved business rules (`TODO(Q-xxx)` — do not invent)
Engineering must **not** guess or hardcode defaults for:
- Cancellation eligibility, cut-off times, partial seat cancellation, fees, or no-show rules (`TODO(Q-001)`).
- Coach count, seat/berth types, numbering, classes, or seat-selection restrictions (`TODO(Q-002)`).
- Capacity scope: whether "100 seats per train" applies per physical train, schedule, or departure (`TODO(Q-003)`).
- Fare structure, route/segment/class pricing, discounts, taxes, rounding, and invoice/receipt rules (`TODO(Q-004)`, `Q-014`).
- Route stop sequences, service calendars/recurrence, and boarding/alighting timing (`TODO(Q-005)`).
- Public booking reference (PNR) format and ticket content (`TODO(Q-006)`).
- Required passenger fields, age/gender rules, and identity verification (`TODO(Q-007)`).
- Notification channels, providers, triggers, templates, and retry limits (`TODO(Q-008)`).
- Temporary booking holds or expiry timers, if any (`TODO(Q-011)`).
- Data retention, TTL durations, privacy notices, consent, and deletion workflows (`TODO(Q-013)`).

---

## 6. MVP (v1) Scope and Exclusions

| In scope (v1 MVP) | Explicitly out of scope (v1 exclusions) |
|---|---|
| Responsive web app (Next.js) for passengers, staff, and admins | Native mobile apps (iOS / Android) |
| Email + password accounts, profile management, Better Auth `httpOnly` session cookie + JWT plugin | Social login / SSO, or unapproved auth providers |
| Journey search (origin, destination, date) and seat/berth selection | Waitlists, overbooking, or real-time WebSocket seat push |
| Atomic booking creation & cancellation (no payment, no refund) | Online payments, gateways, card data, refunds, chargebacks, reconciliation |
| Staff console for catalog, schedules, fares, bookings, and scoped reports | Multi-operator onboarding, marketplace search, or per-operator billing |
| Transactional outbox notifications (channel/provider `TBD`) | Marketing campaigns, loyalty programs, promotions, or discount engines |
| Admin user/role/operator management and immutable audit log visibility | Full external BI / data warehouse pipelines |

---

## 7. Edge Cases and Acceptance Criteria

| Area | Edge case / failure scenario | Expected system behavior & acceptance criteria |
|---|---|---|
| **Concurrent booking** | Two passengers submit bookings for the same trip and overlapping seat(s) simultaneously. | **Given** seat `S1` on trip `T1` is unallocated, **when** two concurrent `POST /api/v1/bookings` requests claim `S1`, **then** exactly one commits (`201 Created`) and the second aborts the transaction on duplicate active allocation key and returns `409 Conflict` (RFC 7807) without partial allocations or booking records. Proven against a real MongoDB replica set. |
| **Idempotent retry** | Client network drops after server commits a booking or cancellation; client retries with the same `Idempotency-Key`. | **Given** a completed operation for `(actorId, operation, Idempotency-Key)`, **when** the identical payload is retried, **then** the API replays the original response without creating duplicate bookings/allocations/outbox rows; **when** the same key is reused with a different payload, **then** the API rejects with `409` or `422` (`422` vs `409` standardized in API contract). |
| **Stale availability** | Seat appears available during search (`FR-004`), but is booked or trip becomes unbookable before submission (`FR-006`). | Booking transaction revalidates trip bookability and seat eligibility inside the transaction; rejects with `409` (seat taken) or `422`/`404` (trip closed/not found) and instructs user to reselect. |
| **Cancellation & seat release** | Authorized user cancels a confirmed booking; another user immediately attempts to book the released seat(s). | **Given** a confirmed booking with active allocations, **when** cancelled atomically, **then** booking status becomes cancelled, all active allocations transition to released (leaving zero active allocations), audit + outbox records commit, response explicitly notes no refund, and the seat can immediately be booked by a subsequent transaction. |
| **Duplicate / invalid cancellation** | User attempts to cancel an already-cancelled booking, another passenger's booking, or outside permitted policy (`Q-001`). | Cancelling another user's booking returns `403`/`404` (IDOR-safe); cancelling outside policy returns `422`; idempotent retry of the same cancellation request replays the cancellation outcome cleanly. |
| **Catalog mutation after booking** | Staff updates a fare, renames a station, or archives a train/route after bookings exist. | Referenced catalog records cannot be hard-deleted (archived only). Existing bookings retain their snapshotted trip, route, fare, and passenger values unaltered. |
| **Cross-operator & IDOR access** | `operator` A queries or mutates `operator` B's trip/booking, or tampers with `operatorId` in request body/query. | Server ignores client-supplied `operatorId` for staff actions and derives scope from authenticated membership; cross-operator access fails with `403`/`404` and has automated negative tests. |
| **Session / token misuse or revocation** | An invalidated Better Auth session cookie or revoked/expired JWT is presented after logout, password reset, or account disablement. | Server rejects the request (`401`), clears/ignores invalid session state, and emits an audit/security log event (without raw token/PII). |
| **Notification provider outage** | Email/SMS provider returns 5xx or times out during booking/cancellation. | Booking/cancellation still succeeds (`201`/`200`) because outbox rows commit locally; background worker retries with backoff up to a bounded limit before marking poison/alerting. |
| **Timezone & midnight boundary** | Train departs at 00:15 `Asia/Dhaka` (18:15 UTC previous day). | Searching by `Asia/Dhaka` travel date returns the trip on the local departure date; stored instant remains UTC (`18:15Z`), displayed in `Asia/Dhaka` (`00:15 +06:00`). |
| **Database outage / transient tx error** | MongoDB experiences failover or `TransientTransactionError` during booking. | Bounded retry runs only for safe transient errors; if unrecoverable, transaction aborts cleanly, returns `503` retryable error with correlation ID, and leaves zero partial booking/allocation state. |
| **Input & injection abuse** | Request sends extra fields, `$where`/`$ne` Mongo operators, dotted keys, or oversized pagination limits. | Boundary Zod schema strips unknown fields, rejects `$`/`.` keys (`400`/`422`), enforces max page size and field allowlists, and never passes raw payloads to Mongoose queries. |

---

## 8. Identified Ambiguities and Essential Questions

The following ambiguities block detailed design or implementation of the affected requirements. **Engineering must not assume answers.** Master tracking is in [scope-v1.md](product/scope-v1.md#8-open-questions) (`Q-001`–`Q-018`).

### 8.1 Core product & operational ambiguities (from `Q-001`–`Q-018`)

1. **Seat capacity scope & layout (`Q-002`, `Q-003`):**
   - Does "100 seats per train" mean 100 seats **per scheduled departure** (assumed in `A-001`), per physical trainset, or per route template?
   - How many coaches, seat classes, berth types, and numbering schemes exist? Are there seat-selection restrictions (e.g., max seats per booking, adjacent-seat rules, gender/age quotas)?
2. **Route, stop, and inventory semantics (`Q-005` — BA ambiguity noted):**
   - If a route has intermediate stops (`A → B → C`), can passengers book intermediate segments (`A → B` and `B → C` sharing one seat on the same trip), or is inventory whole-trip only in v1? *(Segment-based booking fundamentally changes the `seat_allocations` uniqueness key from `(tripId, seatId)` to `(tripId, seatId, segment)`!)*
   - Are schedules recurring via service calendars or created as individual departures?
3. **Staff-initiated trip disruptions (`new BA ambiguity — propose Q-019`):**
   - What happens to confirmed bookings if an `operator` cancels or reschedules a trip? Are bookings bulk-cancelled with notifications, or blocked from trip archival/cancellation until handled?
4. **Booking limits, holds, and passenger data (`Q-006`, `Q-007`, `Q-011`):**
   - Is a single booking limited to a maximum number of seats/passengers, and must every seat map 1-to-1 to a named `BOOKING_PASSENGER`?
   - What passenger fields are mandatory (full name, phone, age/DOB, gender, NID/passport)?
   - Is booking confirmation immediate, or is there a temporary seat hold/expiry timer?
   - What is the required public booking reference (PNR) format and ticket content?
5. **Cancellation & fare rules (`Q-001`, `Q-004`, `Q-014`):**
   - Who can cancel (passenger self-service + staff override), what is the cut-off time before departure, and is partial-seat cancellation of a multi-seat booking allowed?
   - How are fares calculated (flat per route/class, distance/segment-based, passenger category discounts, VAT/taxes, rounding) and are printable/downloadable receipts required despite no online payments?
6. **Notifications, language, auth security & governance (`Q-008`, `Q-009`, `Q-010`, `Q-012`, `Q-013`, `Q-016`, `Q-018`):**
   - Which notification channels/providers (email only vs SMS + email) and templates are required in v1?
   - Which UI languages are required (English, Bengali, or bilingual toggle) and which is default?
   - Are email verification, self-service password reset, and MFA for `operator`/`admin` mandatory at v1 launch?
   - Can `operator` staff create bookings on behalf of walk-in passengers, and can they view audit logs?
   - What are the exact reporting KPIs/exports, retention/deletion rules (including `idempotency_keys` and `audit_events` TTLs), and RPO/RTO targets?

### 8.2 Recommended next step before finalizing
Review and answer the blocking questions above (especially **segment-vs-whole-trip inventory under `Q-005`**, **seat layout `Q-002`/`Q-003`**, **cancellation policy `Q-001`**, **passenger fields `Q-007`**, and **UI languages `Q-009`**) so they can be recorded in [scope-v1.md](product/scope-v1.md) and this SRS can move from **Draft** to **Accepted**.
