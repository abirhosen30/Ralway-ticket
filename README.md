# Railway Ticket Booking System

A production-minded railway ticket booking platform for a single railway operator, designed to grow into multi-operator support without a rewrite.

> **Status: Phase 1 — Project Skeleton (in progress).**
> Phase 0 foundation documentation and ADRs (`ADR-0001`–`ADR-0013`) were reconciled and finalized on 2026-12-12. Separate `server/` (NestJS) and `client/` (Next.js) projects are being bootstrapped per [docs/08-development-roadmap.md](docs/08-development-roadmap.md).

---

## Table of contents

- [Why this project exists](#why-this-project-exists)
- [V1 at a glance](#v1-at-a-glance)
- [Technology stack](#technology-stack)
- [Architecture at a glance](#architecture-at-a-glance)
- [Documentation map](#documentation-map)
- [Planned repository layout](#planned-repository-layout)
- [Current phase and next steps](#current-phase-and-next-steps)
- [Engineering principles](#engineering-principles)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Why this project exists

Passengers need a reliable way to find scheduled trains, choose a seat or berth, and book travel. Railway staff need dependable tools to manage the network, schedules, fares, bookings, and operational reporting. Administrators need controlled access, oversight, and an audit trail.

The system is being built incrementally with explicit engineering standards. The highest-priority quality attributes are:

1. **Booking integrity** — a seat must never be sold twice, even under concurrent requests.
2. **Security and privacy** — least privilege, strong authentication, and careful handling of passenger data.
3. **Operability** — clear deployment, observability, backups, and recovery paths.
4. **Maintainability** — documented decisions, strict module boundaries, and tests that protect critical behavior.

The product is **not** being designed as a demo. It is intended to behave like a production system from the start, while keeping the first release deliberately small.

---

## V1 at a glance

### In scope

| Capability | Summary |
|---|---|
| Passenger web app | Responsive web experience for search, seat/berth selection, booking, cancellation, and account management. |
| Accounts and profiles | Email + password authentication, profile management, and booking history. |
| Search and booking | Find scheduled trips by origin, destination, and date; create and confirm bookings. |
| Seat/berth selection | Select from **100 seats per train** in v1. The coach/seat/berth layout is still to be defined. |
| Cancellations | Cancel a booking and release its seats. **No monetary refunds in v1.** |
| Notifications | Transactional notifications for booking and cancellation events. Channel and provider are TBD. |
| Staff operations console | Manage stations, routes, trains, schedules, fares, and bookings within the operator's scope. |
| Reporting and analytics | Operational reporting for bookings, occupancy, and cancellations. Exact KPIs are TBD. |
| Roles | `passenger`, `operator`, `admin`, with operator-scoped access. |
| Audit | Auditable privileged actions and booking state changes. |

### Explicitly out of scope for v1

- Online payments, payment gateway integration, refunds, chargebacks, and financial reconciliation.
- Multi-operator onboarding and marketplace behavior. The data model is operator-ready, but v1 serves one operator.
- Native mobile applications. The web app is expected to be responsive.
- Any capability not listed as in scope. New business rules must be approved and documented before implementation.

> **Important:** This project does not invent business rules or external integrations. Cancellation windows, fare calculation, taxes, seat layouts, notification providers, and similar rules are tracked as open questions in [V1 Scope and Requirements](docs/product/scope-v1.md).

---

## Technology stack

| Area | Decision |
|---|---|
| Language | TypeScript, strict mode |
| API | NestJS on the Express HTTP adapter (`server/`) |
| Web | Next.js + React (`client/`) |
| Database | MongoDB Atlas |
| Hosting | Vercel for the separate `client/` and `server/` projects in v1; MongoDB Atlas for the database |
| Authentication | Better Auth (MongoDB adapter, Argon2id, `httpOnly` session cookies + JWT plugin, RBAC) |
| Contracts | REST API with an OpenAPI contract and generated client TypeScript types |
| Package manager | `npm` (separate `server/` and `client/` projects; no monorepo) |
| Market | Bangladesh; currency **BDT**; timezone **Asia/Dhaka**; UI languages TBD |
| Payments | None in v1 |

These choices are recorded in [ADR-0009](docs/decisions/ADR-0009-vercel-and-atlas-deployment.md), [ADR-0012](docs/decisions/ADR-0012-separate-client-server-and-openapi-contracts.md), and [ADR-0013](docs/decisions/ADR-0013-better-auth-jwt-and-rbac.md).

---

## Architecture at a glance

The v1 system is a **modular monolith**:

- A Next.js web application serves passengers, operator staff, and administrators.
- A NestJS API contains domain modules with explicit boundaries: identity, passengers, operators, catalog, scheduling, inventory, bookings, notifications, reporting, and audit.
- MongoDB Atlas is the system of record.
- Booking creation and cancellation use multi-document transactions and uniqueness constraints to protect seat inventory.
- External side effects such as notifications use an outbox and asynchronous delivery, never an external call inside a database transaction.
- The API is versioned under `/api/v1` and described by OpenAPI.

See [System Overview](docs/architecture/system-overview.md) and [Data and Consistency](docs/architecture/data-and-consistency.md) for details.

---

## Documentation map

| Document | Purpose |
|---|---|
| [Documentation Index](docs/README.md) | How the docs are organized and how to use them. |
| [Vision and Objectives](docs/product/vision.md) | Problem statement, goals, personas, success measures, constraints. |
| [V1 Scope and Requirements](docs/product/scope-v1.md) | In/out of scope, assumptions, functional requirements, open questions. |
| [Glossary](docs/product/glossary.md) | Shared vocabulary for the domain. |
| [System Overview](docs/architecture/system-overview.md) | Context, containers, modules, key flows, deployment view. |
| [Domain Model](docs/architecture/domain-model.md) | Conceptual entities, relationships, aggregates, invariants. |
| [Data and Consistency](docs/architecture/data-and-consistency.md) | MongoDB modeling, transactions, indexes, idempotency, audit. |
| [Non-Functional Requirements](docs/architecture/non-functional-requirements.md) | Performance, availability, security, accessibility, operations targets. |
| [Engineering Standards](docs/engineering/standards.md) | Coding, API, data, logging, frontend, and documentation standards. |
| [Security & Testing Strategy](docs/07-security-testing.md) | Threat model, authentication, authorization, test layers, critical test cases, CI gates. |
| [Git and Review](docs/engineering/git-and-review.md) | Branching, commits, pull requests, review checklist, releases. |
| [Environments and Deployment](docs/operations/environments-and-deployment.md) | Vercel + Atlas deployment, configuration, rollback, backups. |
| [Observability](docs/operations/observability.md) | Logs, metrics, tracing, health checks, alerts, audit. |
| [Decision Log](docs/decisions/README.md) | Accepted architectural decisions and their rationale. |
| [Roadmap](docs/08-development-roadmap.md) | Incremental delivery phases and phase gates. |
| [AGENTS.md](AGENTS.md) | Mandatory instructions for AI agents and contributors. |

---

## Planned repository layout

```text
railway-ticket-booking/
├── AGENTS.md
├── README.md
├── server/                   # Independent NestJS API project (npm, Better Auth, OpenAPI)
├── client/                   # Independent Next.js web application (npm, generated OpenAPI types)
├── docs/
│   ├── product/
│   ├── architecture/
│   ├── engineering/
│   ├── operations/
│   └── decisions/
└── ...
```

This layout is a target, not a set of generated files. It is created in Phase 1 after approval.

---

## Current phase and next steps

**Current status (2026-12-14):**

- **Phase 0:** Complete (docs/ADRs reviewed; blocking `Q-001`–`Q-019` inventoried/deferred where not Phase-1 blockers).
- **Phase 1 (active):** Mostly complete (~95%) — separate `server/` + `client/` scaffolds, CI, typed env/config, health probes, Better Auth wiring, OpenAPI-generated client types, and baseline tests/typecheck are in place. Rate limiting is wired (Mongo atomic counter adapter; `/api/auth` middleware + booking create/cancel + trip search/seat-map guards) with unit/HTTP 429 tests; CI includes gitleaks secret scan + non-blocking dependency audit visibility + ephemeral real MongoDB replica-set integration job (`server/docker-compose.mongo.yml` also added for local runs). Safe server audit fixes applied. Remaining hardening: collect/record CI run evidence from the replica-set job and resolve remaining dependency audit findings that require breaking upgrades.
- **Phases 2–4:** Partially implemented (catalog/scheduling/search/booking/cancel/reporting/admin/outbox code and UI exist), but several items remain gated by unresolved `TODO(Q-xxx)` business rules and unverified runtime evidence (real replica-set concurrency/load, Playwright+axe E2E).
- **Phase 5:** Started (~38%) (security headers/guards/tests/runbook docs present; secret scan + rate-limit tests + real-Mongo integration harness/CI job added; integration harness now exercises two concurrent bookings against the real service to prove single-seat allocation and idempotent replay; local `npm run verify` preflight added to both projects; Playwright + axe E2E scaffold and CI gate added for keyboard search and WCAG 2.1 AA public pages); launch gates remain open.

**Immediate next steps:**

1. Close Phase 1 hardening gaps (rate limiting wiring + CI/security gates) and keep OpenAPI/client types in sync.
2. Run/record verification against a real MongoDB replica set (booking concurrency/idempotency/indexes).
3. Resolve blocking product rules (`Q-001`–`Q-012`, etc.) before replacing placeholders (fare/reference/hold/identity/notification/report rules).
4. Execute Phase 5 gates: full security matrix, Playwright+axe E2E, backup/PITR restore drill, observability checks.

---

## Engineering principles

- **Document decisions, not just code.** Every significant choice gets an ADR.
- **Business rules come from the product owner.** The team does not invent policy, pricing, tax, or compliance rules.
- **Protect booking integrity first.** Availability is advisory; the booking transaction is authoritative.
- **Keep boundaries explicit.** Modules expose narrow public interfaces and own their data.
- **Secure by default.** Deny by default, validate all input, least privilege, no secrets in the repository.
- **Test the risky paths.** Concurrency, authorization, money, time, and cancellation must be covered.
- **Design for change.** Single-operator today, operator-scoped data and access paths from the start.
- **Run what you build.** Logs, metrics, health checks, backups, and rollback are part of delivery, not afterthoughts.

---

## Roadmap

| Phase | Focus | Gate |
|---|---|---|
| 0 | Foundation: vision, scope, architecture, standards, decisions | Documentation approved; blocking questions answered |
| 1 | Project skeleton: repository, CI, configuration, Mongo connectivity, health checks | CI green; local and preview environments run |
| 2 | Catalog and inventory: stations, routes, trains, schedules, seats, staff console | Staff can define a bookable trip with 100 seats |
| 3 | Passenger experience: accounts, search, booking, cancellation | Critical booking journeys pass concurrency, authz, and e2e tests |
| 4 | Notifications, reporting, and audit visibility | Transactional notifications and operator reports work |
| 5 | Hardening and launch: security review, load tests, backups, runbooks | Production readiness checklist signed off |

See [Roadmap](docs/08-development-roadmap.md) for deliverables, dependencies, and exit criteria.

---

## Contributing

1. Read [AGENTS.md](AGENTS.md) before making any change.
2. Read the relevant product, architecture, and engineering documents.
3. Do not invent business rules or external integrations; use the open-question process.
4. Record architectural changes as new ADRs rather than rewriting accepted decisions.
5. Never commit secrets, credentials, or production personal data.
6. Treat documentation updates as part of the definition of done.

---

## License

TBD. The project owner must choose a license before public distribution.
