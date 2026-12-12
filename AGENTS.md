# AGENTS.md

> **Read this file before changing anything in this repository.**
> It is the mandatory operating contract for AI agents and human contributors. It summarizes project context, hard architecture rules, coding standards, security requirements, and the workflow expected for every change.

---

## 1. Mission and current phase

### Mission

Build a production-minded railway ticket booking system for a single railway operator in Bangladesh, with a data model and access-control design that can grow into multi-operator support without a rewrite.

The system must prioritize:

1. Correctness of seat inventory and booking state.
2. Security and privacy of passenger and staff data.
3. Operability, observability, and recoverability.
4. Maintainability through explicit boundaries, tests, and documented decisions.

### Current phase: Phase 1 — Project Skeleton (Active, 2026-12-12)

Phase 0 documentation and ADRs (`ADR-0001`–`ADR-0013`) were reviewed, reconciled, and finalized on 2026-12-12, and the project owner authorized starting Phase 1+ implementation following [docs/08-development-roadmap.md](docs/08-development-roadmap.md).

**Ongoing rule:** Do not invent unresolved business rules (`Q-001`–`Q-019`); keep `TODO(Q-xxx)` markers where product rules remain open.

---

## 2. Source of truth

When instructions conflict, use this precedence order:

1. An explicit, current instruction from the project owner.
2. Accepted ADRs in [`docs/decisions/`](docs/decisions/README.md).
3. This `AGENTS.md`.
4. [`docs/product/scope-v1.md`](docs/product/scope-v1.md) and the functional requirements in it.
5. Architecture, engineering, security, operations, and testing documents under `docs/`.
6. README files, code comments, and historical discussion.

If two authoritative sources conflict, **stop and ask**. Do not silently choose one, and do not "average" the requirements.

### Change control

- A significant architectural change requires a **new ADR**. Do not rewrite an accepted ADR; supersede it.
- A business-rule change requires product-owner approval and an update to the scope/requirements document.
- A security-relevant change requires review against [`docs/engineering/security.md`](docs/engineering/security.md).
- Documentation updates are part of the definition of done, not optional cleanup.

---

## 3. Product baseline

### Market and locale

- Primary market: **Bangladesh**.
- Currency: **BDT** (ISO 4217), stored as integer **poisha**.
- Timezone for display and schedules: **Asia/Dhaka** (UTC+6, no daylight saving).
- UI languages: **TBD** (Bengali and/or English; see open question Q-009).
- Legal, tax, and privacy requirements require local review. Do not claim compliance with any regulation unless it has been verified and documented.

### Roles

| Role | Intent |
|---|---|
| `passenger` | Self-service account holder who searches, books, cancels own bookings, and manages their profile. |
| `operator` | Railway staff member acting within one operator's scope: catalog, schedules, fares, bookings, reporting. |
| `admin` | Platform administrator: users, roles, operators, global configuration, audit access. |

Exact permissions are not yet finalized (Q-012). Do not invent a permission matrix; implement only what is approved and tested.

### V1 capabilities

- Passenger web experience: search, seat/berth selection, booking, cancellation, accounts and profiles.
- Staff operations console: stations, routes, trains, schedules, fares, bookings, reporting.
- Admin functions: user/role/operator administration and audit visibility.
- **100 seats per train** in v1. Whether this means per physical train, per schedule, or per departure is an open question (Q-003). Model capacity as data; never hardcode `100` in business logic.
- Cancellation is in scope, but **no monetary refunds** and **no online payments** in v1.
- Transactional notifications are in scope; channel and provider are TBD (Q-008).
- Reporting is in scope; exact KPIs and exports are TBD (Q-010).

### Explicit non-goals for v1

- Online payments, payment gateways, refunds, chargebacks, and reconciliation.
- Multi-operator onboarding or marketplace features (operator-ready data model only).
- Native mobile apps.
- Any capability not approved in the scope document.

---

## 4. Technology stack and tooling

These choices are **accepted** unless a new ADR supersedes them.

| Area | Decision |
|---|---|
| Language | TypeScript with `strict: true` |
| API framework | NestJS using the Express HTTP adapter |
| Web framework | Next.js with React (App Router) |
| Database | MongoDB Atlas |
| ODM | Mongoose (with explicit schema and index management) |
| Hosting | Vercel (separate projects for `client/` and `server/`) in v1; MongoDB Atlas for data |
| Authentication | Better Auth (MongoDB adapter, Argon2id, `httpOnly` session cookies + JWT plugin, RBAC) |
| Contracts | REST API, OpenAPI-first codegen (`server/` spec → generated `client/` types), Zod validation |
| Package manager | `npm` (independent `server/` and `client/` projects; no monorepo) |
| API tests | Jest + Supertest |
| Web unit tests | Vitest + React Testing Library |
| End-to-end tests | Playwright |
| Lint/format | ESLint + Prettier |

**Do not introduce a competing framework, ORM/ODM, validation library, test runner, or hosting model without an ADR and project-owner approval.**

### Planned repository layout

```text
server/                 Independent NestJS API project (server/AGENTS.md, Better Auth, OpenAPI)
client/                 Independent Next.js project (client/AGENTS.md, App Router, OpenAPI types)
docs/
  product/              Vision, scope, requirements, glossary
  architecture/         System design, domain model, data consistency, NFRs
  engineering/          Standards, security, testing, git workflow
  operations/           Environments, deployment, observability
  decisions/            ADR index and records
```

Inside `server/src`, organize by **domain module**, and inside each module use a pragmatic layered structure:

```text
modules/<module>/
  api/                  Controllers, request/response mapping
  application/          Use cases and orchestration
  domain/               Entities, value objects, policies, ports
  infrastructure/       Mongoose schemas, repositories, adapters
  <module>.module.ts    NestJS module wiring
```

---

## 5. Architecture rules (MUST)

### 5.1 Modular monolith

- The API is **one deployable modular monolith**, not a set of microservices.
- Each domain module owns its collections and exposes a narrow public interface.
- **No module may read or write another module's collections directly.** Cross-module work goes through a public application service, an explicit port, or a domain event.
- No circular module dependencies.
- The shared kernel is limited to cross-cutting primitives: identifiers, money, time, errors, pagination, and result types. It must not contain business logic.

### 5.2 Layering

- `domain/` must not import NestJS, Mongoose, Express, or HTTP concerns.
- `application/` orchestrates use cases and depends on domain ports.
- `infrastructure/` implements persistence and external adapters.
- `api/` contains transport concerns only: authentication context, validation, mapping, status codes.
- Controllers must be thin. No business logic in controllers, React components, or Mongoose models.
- Persistence models must not leak into the domain or API layers; map explicitly.

### 5.3 Booking integrity

- Seat availability shown to a user is **advisory**. The booking transaction is authoritative.
- Booking creation and seat allocation must occur in a **single MongoDB multi-document transaction**.
- A seat may have at most one **active** allocation per trip. Enforce this with a partial unique index, not only with application checks.
- Handle duplicate-key conflicts as normal concurrency outcomes (HTTP `409`), not as server errors.
- Cancellation must release allocations and update booking state **atomically**.
- Booking and cancellation endpoints must support **idempotency keys**.
- Do not call external services inside a database transaction.

### 5.4 Asynchronous side effects

- Notifications and other external side effects use an **outbox** pattern.
- The outbox record is written in the same transaction as the state change.
- Delivery workers must be idempotent and retryable.
- Do not block a booking response on email/SMS delivery.

### 5.5 Operator readiness

- `Operator` is a first-class entity from day one.
- Operator-owned data carries `operatorId`; staff queries are scoped to the authenticated operator.
- Admin access may be platform-wide but must still be explicit and audited.
- Unique indexes for operator-owned natural keys must include `operatorId`.
- Tests must prove that operator A cannot read or mutate operator B's data.

### 5.6 Serverless deployment constraints

Because v1 runs on Vercel:

- Assume stateless functions: no in-memory session state, caches, or locks that must survive a request.
- Reuse MongoDB connections safely across invocations; do not create a new client per request.
- Keep request handlers within serverless duration limits. No long-running work in the request path.
- Do not rely on the local filesystem for persistence.
- Do not design WebSocket-based features for v1; the deployment target does not support them directly.
- Background work must use Vercel Cron or a separate worker/queue. The choice is recorded in an ADR when implemented.
- Heavy reporting queries must be bounded, paginated, or precomputed; never run unbounded aggregations in a user request.

### 5.7 API and contracts

- All API routes are versioned under `/api/v1`.
- Use REST resources with plural nouns.
- The OpenAPI document is part of the contract and must be kept current; `client/` generates API types from the `server/` OpenAPI specification.
- Request/response schemas are validated at the `server/` boundary with Zod/DTOs, and unknown fields are stripped.
- Errors use RFC 7807 Problem Details with stable application error codes.
- Never expose stack traces, database errors, or internal identifiers to clients.

### 5.8 Money, time, and identifiers

- Store money as integer **poisha** with an explicit currency code (`BDT`). Never use floating point.
- Store instants in **UTC**. Convert to `Asia/Dhaka` only at presentation or schedule-definition boundaries.
- Use explicit timezone context for date-only and local-time values. Never parse ambiguous date strings.
- Use **UUIDv7** strings for domain identifiers stored as MongoDB `_id`.
- Public booking references are separate, unique, human-readable, and must not be derived from sequential IDs. The format is TBD (Q-006).

### 5.9 Data lifecycle

- Referenced catalog records are archived, not hard-deleted.
- Booking records preserve a snapshot of relevant trip, route, fare, and passenger details at the time of booking.
- Audit events are append-only and must not be edited or deleted by application code.
- Schema changes require versioned, reviewable migrations. Do not rely on Mongoose `autoIndex` in production.

---

## 6. Business-rule non-invention policy

This project explicitly forbids inventing business rules or external integrations.

Do **not** invent, assume, or hardcode rules for:

- Cancellation windows, eligibility, partial cancellation, no-show handling, or fees.
- Refund policy, payment timing, or financial reconciliation.
- Fare calculation, classes, discounts, taxes, VAT, rounding, or invoice content.
- Seat/coach layout, seat numbering, berth types, or seat-selection restrictions.
- Schedule recurrence, stop times, platform allocation, or service calendars.
- Booking hold duration or expiry policy.
- Required passenger fields, identity verification, or age/gender rules.
- Notification channels, providers, templates, retry policy, or unsubscribe behavior.
- Reporting KPIs, exports, or retention periods.
- Data retention, privacy notice, consent, or deletion policy.
- Role permissions beyond what is explicitly approved.

When a rule is missing:

1. Find or create an open question ID (for example `Q-014`) in [`docs/product/scope-v1.md`](docs/product/scope-v1.md).
2. Ask the project owner.
3. Record the answer as an assumption or decision.
4. Only then implement.

Use `TODO(Q-xxx)` markers in documentation or code where a rule is intentionally unresolved. Never replace an unknown with a plausible guess.

---

## 7. Coding standards

Full details are in [`docs/engineering/standards.md`](docs/engineering/standards.md). The non-negotiables are:

### TypeScript

- `strict: true`; no implicit `any`.
- Avoid `any`. Use `unknown` plus narrowing at boundaries.
- Prefer immutable data and pure functions for domain logic.
- No non-null assertions unless an invariant is proven immediately above the assertion.
- No floating-point arithmetic for money.

### Naming and structure

- Classes/types: `PascalCase`.
- Variables/functions: `camelCase`.
- Files: `kebab-case` (for example `booking.service.ts`).
- NestJS files: `<name>.controller.ts`, `<name>.service.ts`, `<name>.module.ts`, `<name>.repository.ts`.
- Test files: `<name>.spec.ts` for unit/integration; `<name>.e2e-spec.ts` for API e2e.
- Prefer named exports. Use default exports only where a framework requires them (for example Next.js pages/layouts).

### Errors and validation

- Validate every external input at the boundary with a shared schema.
- Strip unknown fields; do not pass raw request bodies to persistence.
- Use typed domain errors and map them to HTTP responses in the API layer.
- Do not throw strings.
- Return stable error codes; never return stack traces.
- Use `422` for semantically invalid input and `400` for malformed input, consistently.

### Logging and configuration

- Use structured JSON logging. No `console.log` in application code.
- Include a request/correlation ID in logs.
- Never log passwords, tokens, cookies, full payment data, or unnecessary PII.
- Read configuration through a typed configuration module that validates at startup.
- Do not access `process.env` throughout the codebase.
- No secret has a default fallback value.

### Frontend

- Use the Next.js App Router.
- Prefer server components; use client components only when interactivity requires them.
- Never expose secrets or privileged API calls to the browser.
- Align client form validation with the `server/` OpenAPI contract and generated TypeScript types.
- Every form has accessible labels, error messages, and keyboard support.
- Target WCAG 2.1 AA unless the project owner sets a different target.
- Externalize user-facing strings so localization can be added without rewriting components.

### Documentation and comments

- Explain **why**, not what. Do not narrate obvious code.
- Public modules, non-obvious invariants, and security decisions require documentation.
- Remove commented-out code. Use version control instead.
- Update relevant docs and ADRs in the same change.

---

## 8. API standards

- Base path: `/api/v1`.
- JSON, UTF-8, ISO 8601 UTC timestamps.
- Resource identifiers in paths; no PII in URLs.
- Correct status codes: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`.
- Error shape: RFC 7807 Problem Details plus a stable `code` and optional field errors.
- Pagination is mandatory for list endpoints; enforce a maximum page size.
- Filtering and sorting use explicit allowlists.
- Idempotency keys are required for booking creation and cancellation.
- Authentication uses Better Auth with `httpOnly`, `Secure`, `SameSite` session cookies and Better Auth JWT support (never store tokens in `localStorage` or `sessionStorage`).
- Cross-origin access uses an explicit allowlist (`CORS` + Better Auth `trustedOrigins`). Never use `*` for authenticated endpoints.
- Rate-limit authentication, registration, password reset, search, and booking endpoints.
- Breaking API changes require a version change and a migration note.

---

## 9. Data standards

- MongoDB Atlas is the system of record.
- Transactions require a replica set; Atlas provides one. Local development must also use a replica set.
- One logical database per environment. Do not use cross-database transactions.
- All queries must be bounded and supported by an index. Review query plans for new access patterns.
- Never build queries from raw user objects. Reject unexpected keys beginning with `$` or containing `.`.
- Use application-generated UUIDv7 identifiers. Do not expose MongoDB `_id` values as public references.
- Use partial unique indexes for active seat allocations.
- Use TTL indexes only where explicitly approved; document retention implications.
- Use optimistic concurrency (`version` field) for mutable aggregates that can be edited concurrently.
- Snapshot historical values on bookings; do not rely on mutable catalog data for past bookings.
- Manage indexes and schema changes through versioned scripts, not automatic production sync.

See [`docs/architecture/data-and-consistency.md`](docs/architecture/data-and-consistency.md) for transaction boundaries and planned indexes.

---

## 10. Security requirements (MUST)

Full details are in [`docs/engineering/security.md`](docs/engineering/security.md). At minimum:

- **Deny by default.** Every non-public endpoint requires authentication and explicit authorization.
- Enforce authorization in the service/application layer, not only in the UI or route guards.
- Check object-level ownership and operator scope on every read and write (IDOR prevention).
- Hash passwords with **Argon2id** using benchmarked, OWASP-aligned parameters.
- Use Better Auth `httpOnly`, `Secure`, `SameSite` session cookies backed by MongoDB `sessions` (with JWT cookie cache and Better Auth `jwt` plugin where stateless token verification is needed), and revoke sessions on logout, password reset, and privilege changes.
- Do not store session tokens or JWTs in `localStorage` or `sessionStorage`.
- Protect state-changing cookie-based requests against CSRF (SameSite, Better Auth `trustedOrigins`/Origin validation, and explicit CORS allowlists).
- Validate and normalize all input. Prevent NoSQL injection and mass assignment.
- Rate-limit authentication and abuse-prone endpoints using a shared store compatible with serverless.
- Set security headers (HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, frame restrictions).
- Keep secrets in Vercel environment variables or the approved secret store. Never commit secrets, `.env` files, or credentials.
- Use a least-privilege MongoDB user per environment. Do not use an Atlas admin user for the application.
- Do not log PII, tokens, passwords, or sensitive identifiers. Redact and minimize.
- Write immutable audit events for privileged and booking-state actions.
- Require MFA for `admin` and `operator` accounts before production launch unless the owner formally accepts the risk.
- Review new dependencies for security and maintenance. Keep the lockfile committed.
- Target **OWASP ASVS Level 2** for the API and web app unless a different target is approved.
- No card data is collected or processed in v1. Do not add payment-related data fields speculatively.

---

## 11. Testing requirements

Full details are in [`docs/engineering/testing.md`](docs/engineering/testing.md). At minimum:

- Every behavior change includes tests.
- Critical domain invariants have unit tests.
- Repository, transaction, and index behavior are tested against a **real MongoDB replica set**, not mocks.
- Concurrency tests must prove that two simultaneous bookings cannot allocate the same seat.
- Every role/endpoint combination has positive and negative authorization tests.
- Critical user journeys have end-to-end coverage: search → book → cancel, and staff schedule → seat availability.
- API contracts are validated against OpenAPI.
- Security tests cover injection, IDOR, token misuse, rate limiting, and enumeration.
- No test may weaken an assertion to hide a real failure.
- Flaky tests are quarantined and fixed; do not paper over them with retries.
- CI must run lint, typecheck, unit/integration tests, build, and secret scanning. E2E runs before release.

---

## 12. Git, commits, and pull requests

Full details are in [`docs/engineering/git-and-review.md`](docs/engineering/git-and-review.md). At minimum:

- Trunk-based development with short-lived branches.
- Conventional Commits (for example `feat(booking): add seat allocation transaction`).
- Small pull requests with a clear scope.
- No direct pushes to the protected main branch.
- Required checks must pass before merge.
- Security-sensitive changes, database indexes, transactions, and auth require focused review.
- Documentation and ADR updates ship with the change.
- Do not rewrite shared history or force-push shared branches.
- Ask before destructive operations: deleting data, dropping collections, resetting environments, or removing files you did not create.

---

## 13. Definition of Done

A change is done only when all applicable items are true:

- Acceptance criteria are met and documented.
- Tests cover the change, including failure and authorization paths.
- Typecheck, lint, tests, and build pass.
- Security implications are reviewed.
- Data changes include indexes/migrations and a rollback or compatibility plan.
- Observability is sufficient (logs, metrics, health signals).
- Accessibility requirements are met for user-facing changes.
- Documentation, open questions, and ADRs are updated.
- No secrets or real PII are included.
- The change can be deployed and rolled back safely.

---

## 14. Instructions for AI agents

### Before acting

1. Read `README.md`, this file, the [documentation index](docs/README.md), and the documents relevant to the task.
2. Identify the current phase. In Phase 0, do not write application code.
3. Restate the task and its constraints internally. If a requirement is ambiguous, ask.
4. Check the open questions. If the task depends on an unanswered business rule, stop and ask rather than guessing.

### While working

- Keep changes scoped to the request. Do not opportunistically refactor unrelated areas.
- Follow existing patterns and established decisions.
- Do not invent APIs, database fields, providers, business rules, or external integrations.
- Do not add dependencies without justification, security review, and (for architectural choices) an ADR.
- Do not modify accepted ADRs. Supersede them with a new ADR.
- Do not weaken tests, disable checks, or suppress errors to make a build pass.
- Do not commit secrets, credentials, tokens, or personal data.
- Do not run destructive commands or modify unrelated user work.
- Use `TODO(Q-xxx)` for unresolved business rules; never substitute a guessed value.
- If a task requires a product decision, present options and ask.

### After working

- Run the relevant checks (typecheck, lint, tests, build) and report the actual results.
- Update documentation, open questions, and ADRs in the same change.
- State what was changed, what was verified, and what remains uncertain.
- If something could not be verified, say so explicitly. Do not claim success without evidence.

### Hard prohibitions

- Generating application code during Phase 0.
- Inventing business rules or third-party integrations.
- Bypassing or weakening security controls.
- Committing secrets or production data.
- Silently changing scope, architecture, or accepted decisions.
- Hiding failures or reporting unverified success.

---

## 15. Current blockers and Phase 0 exit criteria

### Blocking open questions

These must be answered before the dependent implementation phase begins. The master list is in [`docs/product/scope-v1.md`](docs/product/scope-v1.md#open-questions).

- **Q-002** — Seat/coach layout, berth types, numbering, and classes.
- **Q-004** — Fare model, taxes, discounts, and rounding.
- **Q-005** — Schedule/trip model, stops, recurrence, and time handling.
- **Q-006** — Booking reference format and ticket content.
- **Q-007** — Required passenger data and identity rules.
- **Q-008** — Notification channels, provider, templates, and triggers.
- **Q-009** — UI languages and localization strategy.
- **Q-011** — Booking hold/expiry policy, if any.
- **Q-012** — Operator/admin permission matrix and approval flows.

### Phase 0 exit checklist

- [x] Documentation set reviewed, reconciled, and finalized (2026-12-12).
- [x] Blocking open questions inventoried (`Q-001`–`Q-019` in `scope-v1.md`) and explicitly deferred where they do not block Phase 1 foundation.
- [x] Stack, deployment, authentication, tenancy, and operational defaults confirmed (`ADR-0001`–`ADR-0013`).
- [x] Non-functional targets reviewed (`docs/architecture/non-functional-requirements.md`).
- [x] Phase 1 scope and exit criteria approved (`docs/08-development-roadmap.md`).
- [x] Explicit instruction received to begin Phase 1 (2026-12-12).

**Phase 1 — Project Skeleton is now active.** Do not invent business rules for unresolved `TODO(Q-xxx)` items.

---

## 16. Key links

- [README](README.md)
- [Client Instructions](client/AGENTS.md)
- [Server Instructions](server/AGENTS.md)
- [Documentation Index](docs/README.md)
- [SRS (01-requirements.md)](docs/01-requirements.md)
- [Business Logic (02-business-logic.md)](docs/02-business-logic.md)
- [System Architecture (03-architecture.md)](docs/03-architecture.md)
- [Database Design (04-database-design.md)](docs/04-database-design.md)
- [REST API Design (05-api-design.md)](docs/05-api-design.md) & [OpenAPI 3.1](docs/openapi.yaml)
- [UI/UX Design (06-ui-ux-design.md)](docs/06-ui-ux-design.md)
- [Security & Testing (07-security-testing.md)](docs/07-security-testing.md)
- [Development Roadmap (08-development-roadmap.md)](docs/08-development-roadmap.md)
- [Release Readiness Report (09-release-report.md)](docs/09-release-report.md)
- [Vision and Objectives](docs/product/vision.md)
- [V1 Scope and Requirements](docs/product/scope-v1.md)
- [Glossary](docs/product/glossary.md)
- [System Overview](docs/architecture/system-overview.md)
- [Domain Model](docs/architecture/domain-model.md)
- [Data and Consistency](docs/architecture/data-and-consistency.md)
- [Non-Functional Requirements](docs/architecture/non-functional-requirements.md)
- [Engineering Standards](docs/engineering/standards.md)
- [Decision Log](docs/decisions/README.md)
