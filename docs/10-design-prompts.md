# Step-by-Step Design Prompts Playbook — Railway Ticket Booking System

> **Purpose:** A sequential, copy-paste-ready prompt guide for designing a production-minded Railway Ticket Booking System from scratch (Phase 0 foundation through agent workspace setup), tailored to separate `server/` (NestJS + MongoDB Atlas + Better Auth) and `client/` (Next.js App Router) applications.
> **Related outputs in this repository:** [01-requirements.md](01-requirements.md) · [02-business-logic.md](02-business-logic.md) · [03-architecture.md](03-architecture.md) · [04-database-design.md](04-database-design.md) · [05-api-design.md](05-api-design.md) · [openapi.yaml](openapi.yaml) · [06-ui-ux-design.md](06-ui-ux-design.md) · [07-security-testing.md](07-security-testing.md) · [08-development-roadmap.md](08-development-roadmap.md) · [09-release-report.md](09-release-report.md)

---

## How to Use This Playbook

1. Run each prompt **in order** (Steps 1 → 10) in a new or continuing design session.
2. Review and answer any `TODO(Q-xxx)` open questions surfaced at each step before locking downstream designs.
3. Keep Phase 0 **documentation-only** (`No application code`) until all blocking questions and architecture decisions are approved.

---

## Step 1 — Project Constitution, Scope & Open Questions

**Goal:** Establish `AGENTS.md`, product vision, v1 boundaries (single operator in Bangladesh, BDT/`poisha`, `Asia/Dhaka`, 100 seats/train, no online payments/refunds in v1), and an explicit open-question gate so the AI never invents business rules.

```text
Act as a principal product & software architect.

I want to design a production-minded Railway Ticket Booking System for a single railway operator in Bangladesh (with an operator-ready data model for future multi-operator support).

Constraints:
- Currency: BDT (stored as integer poisha).
- Timezone: Asia/Dhaka (UTC+6) for display/schedules; store instants in UTC.
- Capacity: 100 seats per train in v1 (modeled as data, never hardcoded).
- No online payments, payment gateways, or monetary refunds in v1.
- Roles: passenger, operator, admin.
- Phase 0 rule: documentation only — no application code.
- Never invent missing business rules (cancellation cut-offs, fare formulas, coach layouts, passenger ID fields, notification providers). Track them as numbered open questions (Q-xxx).

Create:
1. AGENTS.md (project operating contract and Phase 0 hard stop)
2. docs/product/vision.md
3. docs/product/scope-v1.md (resolved decisions, in/out of scope, functional requirements FR-001..FR-011, and open questions Q-xxx)
4. docs/product/glossary.md

No application code.
```

---

## Step 2 — Software Requirements & Domain Business Logic

**Goal:** Formalize actors, edge cases, state transitions, and booking/cancellation workflows (`docs/01-requirements.md`, `docs/02-business-logic.md`).

```text
Read AGENTS.md and docs/product/scope-v1.md.

Act as a senior business analyst and domain architect.

Produce:
1. docs/01-requirements.md — Full SRS covering stakeholders, provisional role/permission matrix, FR-001 to FR-011, NFR summary, settled constraints, and edge-case acceptance criteria (concurrent booking, idempotent retry, stale availability, catalog edits after booking, timezone midnight boundary).
2. docs/02-business-logic.md — Passenger, operator, and admin workflows, seat allocation state transitions, booking lifecycle (no payments in v1), atomic booking & cancellation sequence diagrams (Mermaid), and unresolved TODO(Q-xxx) rules.

No application code.
```

---

## Step 3 — System Architecture & Technology Stack ADRs

**Goal:** Lock in the separate `server/` + `client/` (`npm`, no monorepo) architecture, NestJS modular monolith, Next.js App Router, Better Auth, MongoDB Atlas, and Vercel deployments (`docs/03-architecture.md` + `docs/decisions/`).

```text
Read AGENTS.md, docs/01-requirements.md, and docs/02-business-logic.md.

Act as a senior software architect.

Design the system architecture and record key Architecture Decision Records (ADRs):
- Separate client/ (Next.js App Router) and server/ (NestJS on Express) projects using npm (no monorepo).
- Both deployed as separate Vercel projects, backed by MongoDB Atlas (replica set).
- OpenAPI-first contract codegen (server/ emits OpenAPI; client/ generates TypeScript types).
- Better Auth mounted in server/ with MongoDB adapter, Argon2id password hashing, httpOnly session cookies, JWT plugin, and RBAC/MFA readiness.
- Modular monolith boundaries (domain/, application/, infrastructure/, api/) and transactional outbox for async notifications.

Save:
- docs/03-architecture.md (with Mermaid container & module dependency diagrams)
- docs/decisions/ADR-0001..ADR-xxxx

No application code.
```

---

## Step 4 — MongoDB Database & Concurrency Design

**Goal:** Design all collections, module ownership, UUIDv7 `_id`s, `$jsonSchema` validators, and the multikey partial unique index that prevents double booking (`docs/04-database-design.md`).

```text
Read AGENTS.md, docs/02-business-logic.md, and docs/03-architecture.md.

Act as a senior database architect.

Design the MongoDB Atlas database schema in docs/04-database-design.md:
- Define collection ownership per NestJS module (including Better Auth collections: users, sessions, accounts, verifications, jwks, two_factors).
- Use application-generated UUIDv7 string _id values, integer poisha (BDT), UTC timestamps, and explicit Asia/Dhaka YYYY-MM-DD schedule dates.
- Design embedded stops[] + stopStationIds on trips for indexed multi-station search.
- Design seat_allocations with legIndexes and a multikey partial unique index { tripId: 1, seatId: 1, legIndexes: 1 } (status in ["held", "active"]) to prevent double booking for both whole-trip and segment-based journeys.
- Define idempotency_keys, audit_events (append-only), notification_outbox, representative JSON documents, complete index catalog, and $jsonSchema/migration rules (autoIndex: false).
- Include a Mermaid ER diagram and no payment/card fields in v1.

No application code.
```

---

## Step 5 — REST API Design & OpenAPI 3.1 Specification

**Goal:** Define every endpoint, Better Auth boundary, Zod validation, RFC 7807 errors, cursor pagination, and the machine-readable OpenAPI `3.1.0` contract (`docs/05-api-design.md`, `docs/openapi.yaml`).

```text
Read AGENTS.md and docs/01-requirements.md through docs/04-database-design.md.

Act as a senior backend architect.

Design the REST API for our Railway Ticket Booking System covering Better Auth (/api/auth/*), users, passengers, stations, trains/coaches/seats, routes, fares, schedules/trips, seat maps, bookings/cancellations, reporting, admin operations, internal cron jobs, and the explicit v1 payment/refund exclusion.

For every endpoint define:
- HTTP method and URL (/api/v1/*)
- Request and response schemas
- Authentication and permissions (cookieAuth, bearerAuth, cronAuth)
- Validation and RFC 7807 Problem Details error responses
- Status codes (200, 201, 400, 401, 403, 404, 409, 422, 429, 500, 503)
- Cursor pagination and allowlisted filtering/sorting

Generate a valid OpenAPI 3.1.0 specification and verify consistency with docs/04-database-design.md and business rules.

Save:
- docs/05-api-design.md
- docs/openapi.yaml

No application code. List any unresolved business rules.
```

---

## Step 6 — Client UI/UX, Wireframes & Accessibility Design

**Goal:** Design the Next.js App Router frontend, dashboards, accessible seat map, forms, error states, and Mermaid user flows (`docs/06-ui-ux-design.md`).

```text
Read AGENTS.md, docs/01-requirements.md, docs/02-business-logic.md, docs/05-api-design.md, and docs/openapi.yaml.

Act as a senior UI/UX designer.

Design the client/ Next.js App Router application:
- Sitemap and role-aware navigation (Public/Passenger, Operator Console, Admin Console)
- Passenger, Operator Staff, and Platform Admin dashboards
- Page-by-page ASCII wireframes (including Better Auth login/register/2FA, search, interactive seat map, booking review, confirmation with no-payment notice, cancellation modal with no-refund notice, and catalog/audit pages)
- Reusable Server/Client UI components
- Forms, Zod validation, Idempotency-Key retry handling, and RFC 7807 field error mapping
- Loading, empty, success, and error recovery states
- Responsive breakpoints (mobile sticky CTA, tablet, desktop) and WCAG 2.1 AA accessibility (keyboard roving tabindex, aria-live, non-color-only seat states, i18n keys for EN/BN)
- Mermaid user-flow diagrams

Save as docs/06-ui-ux-design.md. No frontend code.
```

---

## Step 7 — Security Architecture, Threat Model & QA Testing Strategy

**Goal:** Analyze the separate `client/` + `server/` trust boundaries against OWASP ASVS Level 2 & API Top 10, double-booking concurrency risks, and a full test matrix (`docs/07-security-testing.md`).

```text
Read AGENTS.md and docs/01-requirements.md through docs/06-ui-ux-design.md.

Act as a senior security engineer and QA architect.

Analyze our separate client/ and server/ architecture and create docs/07-security-testing.md covering:
- Authentication (Better Auth, Argon2id, httpOnly cookies + JWT plugin, session revocation, MFA) and authorization security requirements
- Role-based access control (RBAC), IDOR prevention, and operatorId tenant scoping
- API security and input validation (Zod stripping, NoSQL $/. injection defense, CORS/CSRF, security headers, PII log redaction)
- Payment security (v1 exclusion verification + tamper-proof integer poisha readiness)
- Seat reservation concurrency risks and multi-layer double-booking prevention
- STRIDE threat model and risk assessment table (including Vercel dynamic egress vs Atlas)
- Multi-layer testing strategy (unit, real MongoDB replica-set integration/concurrency, Supertest/OpenAPI, security matrix, Vitest/RTL, Playwright + axe-core)
- 20 concrete Given/When/Then critical test cases and acceptance criteria

Reference OWASP ASVS Level 2 and OWASP API Security Top 10 where relevant. No application code.
```

---

## Step 8 — Implementation Roadmap & Task Breakdown

**Goal:** Break the entire build into Phases 0–5, epics, and small independently verifiable tasks with strict server-before-client ordering (`docs/08-development-roadmap.md`).

```text
Read AGENTS.md and docs/01-requirements.md through docs/07-security-testing.md.

Act as a senior engineering manager.

Create an implementation roadmap for our separate client/ and server/ applications in docs/08-development-roadmap.md:
- Organize into phases (0–5), milestones, epics, and small (1–3 day) tasks
- Define client/ vs server/ responsibilities
- Enforce server API + OpenAPI completion before dependent client integrations
- Identify parallelizable tracks
- Specify dependencies, Q-xxx blockers, priorities (P0/P1), acceptance criteria, and required tests for every task
- Include a Mermaid phase/dependency flowchart

Do not start coding.
```

---

## Step 9 — Release Readiness Audit

**Goal:** Audit all 11 release-readiness dimensions and document blockers before Phase 1 or production deployment (`docs/09-release-report.md`).

```text
Read AGENTS.md and all documents in docs/.

Act as a senior DevOps engineer and release manager.

Audit the repository across:
- Client/server integration, API contracts, auth/authz, database integrity, booking concurrency, payment handling, automated tests, production environment variables, logging/monitoring, backups/recovery, and deployment/rollback procedures.

Identify all release blockers and documentation gaps. Do not fix blockers or deploy without approval.

Save as docs/09-release-report.md.
```

---

## Step 10 — AI Agent / OpenCode Workspace Setup

**Goal:** Configure root + scoped instructions and least-privilege subagents so implementation stays clean and bounded.

```text
Set up permanent OpenCode instructions and subagents for this project without modifying application code:
1. Update AGENTS.md (root rules) and create client/AGENTS.md and server/AGENTS.md referencing docs/04-database-design.md through docs/08-development-roadmap.md.
2. Create .opencode/agents/{backend,frontend,database,reviewer,security}.md with mode: subagent, inherited model, and least-privilege permissions (frontend restricted to client/, backend restricted to server/ + docs/openapi.yaml, database advisory-by-default, reviewer & security read-only).
3. Create opencode.json keeping Build as primary agent, allowing Build to invoke the 5 subagents, blocking .env reads/edits, and requiring approval for destructive commands, dependency changes, and production deployments.
```

---

## Phase 1 Execution Prompt (Use Only After Approving Phase 0 Exit)

Once you have answered the blocking `Q-xxx` questions in [scope-v1.md](product/scope-v1.md#8-open-questions) and approved exiting Phase 0, use this template one task at a time:

```text
I approve exiting Phase 0 and starting Phase 1.

Read AGENTS.md, server/AGENTS.md (or client/AGENTS.md), and docs/08-development-roadmap.md.
Implement only task [T-101] from docs/08-development-roadmap.md.

Before coding:
1. Inspect existing files.
2. Explain the implementation approach.
3. List dependencies and affected files.

After coding:
- Run lint, typecheck, and relevant tests and report actual results.
- Delegate review to the reviewer (and security if auth/API/DB) subagent.
- Update relevant docs if contracts or schemas changed.
```
