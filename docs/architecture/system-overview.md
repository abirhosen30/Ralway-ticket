# System Overview

> **Status:** Proposed · **Owner:** Architecture · **Last updated:** 2026-12-12

This document describes the v1 system structure: context, containers, modules, dependency rules, key flows, and deployment view. It is the entry point for architecture reviews.

Related decisions:

- [ADR-0003: Modular monolith](../decisions/ADR-0003-modular-monolith.md)
- [ADR-0004: MongoDB Atlas and transactional consistency](../decisions/ADR-0004-mongodb-and-transactions.md)
- [ADR-0005: REST, OpenAPI, and generated client contracts](../decisions/ADR-0005-rest-openapi-contracts.md)
- [ADR-0006: Operator-ready tenancy](../decisions/ADR-0006-operator-ready-tenancy.md)
- [ADR-0009: Vercel and Atlas deployment](../decisions/ADR-0009-vercel-and-atlas-deployment.md)
- [ADR-0010: Seat inventory and 100-seat constraint](../decisions/ADR-0010-seat-inventory-and-capacity.md)
- [ADR-0012: Separate server and client projects](../decisions/ADR-0012-separate-client-server-and-openapi-contracts.md)
- [ADR-0013: Better Auth, JWT, and RBAC](../decisions/ADR-0013-better-auth-jwt-and-rbac.md)

---

## 1. Architectural drivers

| Driver | Implication |
|---|---|
| No double booking | Transactional seat allocation, partial unique indexes, concurrency tests. |
| Single operator now, multi later | `Operator` entity and operator-scoped access paths from day one. |
| Small team | One deployable API (`server/`), one web app (`client/`), OpenAPI-first generated TypeScript contracts. |
| Vercel serverless hosting | Stateless functions, connection reuse, no long-running request work, no WebSockets. |
| MongoDB Atlas | Multi-document transactions, application-enforced referential integrity, index discipline. |
| Security and audit | Server-side authorization, immutable audit events, least privilege, PII minimization. |
| No payments in v1 | No payment module, gateway, card data, or refund workflow. |
| Incomplete business rules | Explicit open questions; no invented policy. |

---

## 2. Architectural style

The API is a **modular monolith**. It is deployed as one logical application but organized into domain modules with explicit boundaries.

Why this style:

- The v1 domain is not large enough to justify distributed-system overhead.
- Booking integrity benefits from a single transactional boundary.
- A small team can move faster with one deployable and one contract.
- Module boundaries keep the option to extract services later if a real scaling or organizational need appears.

The web app is a separate Next.js application that consumes the versioned REST API. Both deploy to Vercel in v1.

---

## 3. System context

```mermaid
flowchart LR
    Passenger["Passenger"] --> Web["Next.js Web App"]
    Staff["Operator Staff"] --> Web
    Admin["Administrator"] --> Web

    Web -->|"HTTPS /api/v1"| API["NestJS API"]
    API -->|"TLS"| Atlas[("MongoDB Atlas")]
    API -.->|"Provider TBD"| Notify["Email / SMS Provider"]
    Cron["Vercel Cron"] --> API

    classDef external fill:#f8f8f8,stroke:#999,stroke-dasharray: 5 5;
    class Notify external;
```

**Actors**

- **Passenger:** public user with an account, searching and booking travel.
- **Operator staff:** railway employee using the staff console within one operator's scope.
- **Administrator:** platform-level user managing users, roles, operators, and audit access.

**External systems**

- **MongoDB Atlas:** managed database, transactions, backups.
- **Notification provider:** email/SMS delivery. Channel and provider are TBD (Q-008).
- **Vercel:** hosting, serverless functions, cron, preview deployments.

No payment provider is part of v1.

---

## 4. Container view

```mermaid
flowchart TB
    subgraph Vercel["Vercel"]
        Web["Next.js Web App"]
        API["NestJS API\n(serverless functions)"]
        Cron["Scheduled Jobs\n(Vercel Cron)"]
    end

    Atlas[("MongoDB Atlas\nreplica set")]
    Notify["Email / SMS Provider\n(TBD)"]
    Logs["Platform Logs / Monitoring"]

    Web -->|"/api/v1 rewrite or HTTPS"| API
    API -->|"MongoDB driver\nTLS, pooled"| Atlas
    Cron -->|"authenticated job endpoint"| API
    API -.->|"outbox worker"| Notify
    API --> Logs
    Atlas --> Logs
```

### Containers

| Container | Responsibility | Notes |
|---|---|---|
| Next.js web app | Passenger, staff, and admin UI; server-side rendering; form handling; calls the API. | No secrets or privileged database access in the browser. |
| NestJS API | Authentication, authorization, domain logic, persistence, API contract. | Modular monolith; Express adapter. |
| Scheduled jobs | Notification retries, expiry/maintenance tasks, precomputed reports. | Must be idempotent and authenticated. Exact scheduler choice TBD. |
| MongoDB Atlas | System of record; transactions; indexes; backups. | Replica set required. |
| Notification provider | Email/SMS delivery. | Provider and channels TBD (Q-008). |

### Request routing

Prefer serving the API under the same site origin or same-site subdomains as the web app (for example, `/api/*` rewritten to `server/`, or `app.<domain>` + `api.<domain>` with Better Auth `crossSubDomainCookies`) so session cookies remain first-party. If separate origins are used (e.g., separate Vercel preview URLs), configure `SameSite=None; Secure`, explicit `CORS` (`credentials: true`), Better Auth `trustedOrigins`, and origin-based CSRF checks. The final routing configuration is part of Phase 1/ADR-0009/ADR-0013 follow-up.

---

## 5. Module catalog

Each module owns its collections and exposes a narrow public interface. The table is a design target; collection names may change during implementation with an ADR if the boundary changes.

| Module | Responsibility | Owns (planned collections) | Key collaborators |
|---|---|---|---|
| **identity** | Better Auth integration (`emailAndPassword` + Argon2id, sessions, JWT plugin, `admin`/`twoFactor` plugins), registration, login, logout, role assignment, session revocation | `users`, `sessions`, `accounts`, `verifications`, `jwks`, `two_factors` (`Q-018`) | operators, passengers, audit |
| **operators** | Operator records and staff membership | `operators`, `operator_memberships` | identity, audit |
| **passengers** | Passenger profile data | `passenger_profiles` | identity, bookings |
| **catalog** | Stations, routes, route stops, trains, coaches, seats, fares | `stations`, `routes`, `route_stops`, `trains`, `coaches`, `seats`, `fares` | operators, scheduling, bookings |
| **scheduling** | Scheduled trips/departures and service calendars | `trips`, `service_calendars` | catalog, inventory, bookings |
| **inventory** | Seat availability, active allocations, holds (if approved), release on cancellation | `seat_allocations` | scheduling, catalog, bookings |
| **bookings** | Booking aggregate, booking passengers, cancellation | `bookings`, `booking_passengers` | identity, inventory, catalog, scheduling, audit, notifications |
| **notifications** | Outbox processing, templates (TBD), delivery adapters | `notification_outbox`, `notification_templates` (TBD) | bookings, identity |
| **reporting** | Read models and report queries | Derived read models (TBD) | bookings, inventory, catalog |
| **audit** | Immutable audit events and query access | `audit_events` | all privileged modules |
| **platform** | Health, configuration, cross-cutting technical concerns | None (or operational metadata) | all modules |

### Module boundaries

- A module's public interface is its application services and published domain events, not its collections.
- Cross-module reads/writes go through the owning module.
- Reporting may read derived read models, but may not mutate domain collections.
- Notifications react to events/outbox records; no domain module depends on delivery success.
- Audit is append-only and must not be used as a mutable business log.
- The shared kernel contains only identifiers, money, time, errors, pagination, and result primitives.

---

## 6. Dependency rules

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
    Notifications["notifications"] -.->|"consumes events"| Bookings
    Reporting["reporting"] -.->|"reads models"| Bookings
    Audit["audit"] -.->|"receives events"| Bookings
```

**Rules:**

1. Dependencies point toward domain concepts, not infrastructure.
2. `domain/` has no NestJS, Mongoose, Express, or HTTP imports.
3. No circular module dependencies.
4. No module imports another module's Mongoose schemas or repositories.
5. Cross-module side effects are explicit: application calls or domain events, not shared mutable state.
6. Transactions may span modules only through an explicit application-layer unit of work; the owning module exposes the operation.
7. The shared kernel must not become a dumping ground for business logic.

---

## 7. Key flows

### 7.1 Journey search

```mermaid
sequenceDiagram
    autonumber
    actor P as Passenger
    participant W as Next.js Web
    participant A as NestJS API
    participant S as Scheduling
    participant I as Inventory
    participant D as MongoDB Atlas

    P->>W: Origin, destination, date
    W->>A: GET /api/v1/trips?...
    A->>S: Find candidate trips
    S->>D: Query trips, routes, stops
    A->>I: Availability summary
    I->>D: Query active allocations
    A-->>W: Results with advisory availability
    W-->>P: Display trips
```

Availability in search results is **advisory**. The booking transaction rechecks it.

### 7.2 Create booking

```mermaid
sequenceDiagram
    autonumber
    actor P as Passenger
    participant W as Next.js Web
    participant A as NestJS API
    participant B as Bookings
    participant I as Inventory
    participant D as MongoDB Atlas

    P->>W: Select seats and confirm
    W->>A: POST /api/v1/bookings (Idempotency-Key)
    A->>A: Authenticate, authorize, validate
    A->>B: Create booking
    B->>I: Reserve seats
    I->>D: Start transaction
    I->>D: Recheck availability; insert active allocations
    B->>D: Insert booking and booking passengers
    B->>D: Insert audit event and notification outbox record
    D-->>B: Commit
    B-->>A: Booking reference
    A-->>W: 201 Created
    W-->>P: Confirmation
    Note over D: Notification delivery happens after commit, never inside the transaction
```

### 7.3 Cancel booking

```mermaid
sequenceDiagram
    autonumber
    actor U as Passenger / Staff
    participant W as Next.js Web
    participant A as NestJS API
    participant B as Bookings
    participant I as Inventory
    participant D as MongoDB Atlas

    U->>W: Cancel booking
    W->>A: POST /api/v1/bookings/{id}/cancel (Idempotency-Key)
    A->>A: Authenticate and authorize
    A->>B: Cancel booking
    B->>D: Start transaction
    B->>D: Mark booking cancelled
    B->>I: Release active allocations
    B->>D: Insert audit event and notification outbox record
    D-->>B: Commit
    A-->>W: 200 Cancelled (no refund)
    W-->>U: Confirmation with no-refund notice
```

### 7.4 Notification outbox

```mermaid
flowchart LR
    T["Booking/cancellation transaction"] -->|"same commit"| O[("notification_outbox")]
    C["Vercel Cron / worker"] -->|"claim pending rows"| O
    C -->|"send"| P["Provider (TBD)"]
    C -->|"mark sent / retry"| O
```

Delivery must be idempotent. A failed notification never rolls back a confirmed booking.

---

## 8. Deployment view

```mermaid
flowchart TB
    subgraph Production["Vercel production"]
        WebP["Next.js production"]
        APIP["NestJS API production"]
    end
    subgraph Preview["Vercel previews"]
        WebV["Next.js preview"]
        APIV["NestJS API preview"]
    end
    AtlasP[("Atlas production")]
    AtlasV[("Atlas preview/dev")]
    Provider["Notification provider (TBD)"]

    WebP --> APIP
    WebV --> APIV
    APIP --> AtlasP
    APIV --> AtlasV
    APIP -.-> Provider
```

Operational details are in [Environments and Deployment](../operations/environments-and-deployment.md). Key constraints:

- Serverless functions are stateless and time-bounded.
- MongoDB connections must be pooled/reused across invocations.
- No WebSocket-based features in v1.
- Background jobs run through Vercel Cron or a dedicated worker.
- Heavy reporting must be bounded or precomputed.
- Atlas network access and least-privilege credentials require explicit configuration.

---

## 9. Cross-cutting concerns

| Concern | Approach |
|---|---|
| Authentication | Better Auth (MongoDB adapter, Argon2id, `httpOnly` session cookies + JWT plugin). |
| Authorization | RBAC plus object-level and operator-scope checks in the application layer. |
| Validation | Shared Zod schemas at API boundaries; domain invariants in the domain layer. |
| Error handling | Typed domain errors mapped to RFC 7807 responses with stable codes. |
| Logging | Structured JSON, correlation IDs, PII redaction. |
| Configuration | Typed, validated at startup; secrets from environment. |
| Observability | Health checks, metrics, tracing where available, alerts. |
| Audit | Append-only events for privileged and booking-state actions. |
| Idempotency | Idempotency keys for booking/cancellation; outbox idempotency. |
| Rate limiting | Shared store; applied to auth, search, and booking endpoints. |
| Data protection | TLS, Atlas encryption at rest, least privilege, PII minimization. |

---

## 10. Deliberately deferred

The following are not part of v1 architecture and must not be built speculatively:

- Payment gateway, payment state machine, refunds, and reconciliation.
- Multi-operator onboarding, cross-operator search, and per-operator billing.
- Microservices, event streaming platforms, and distributed sagas.
- Real-time WebSocket seat updates.
- Native mobile clients.
- Full data warehouse or external BI integration.
- Provider-specific notification SDKs before the provider is chosen.

Adding any of these requires a new ADR and scope approval.

---

## 11. Review checklist

- [ ] Module boundaries are respected; no cross-module collection access.
- [ ] Booking and cancellation remain transactional.
- [ ] External side effects use the outbox.
- [ ] Operator scoping is enforced and tested.
- [ ] Serverless constraints are respected.
- [ ] API contract and errors are documented.
- [ ] Security, privacy, and audit requirements are addressed.
- [ ] Operational impact is understood.
