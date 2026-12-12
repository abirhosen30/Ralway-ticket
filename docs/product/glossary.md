# Glossary

> **Status:** Living document · **Owner:** Product/Architecture · **Last updated:** 2026-12-11

This glossary defines the shared vocabulary used across product, architecture, engineering, and operations. When a term has a business-specific meaning that is not yet decided, it is marked **TBD** with the relevant open question.

---

## Core terms

| Term | Definition | Notes |
|---|---|---|
| **Passenger** | A person who travels on a train and may hold a booking. | A passenger may be the account holder or a person named on someone else's booking. The exact passenger-data rules are TBD (Q-007). |
| **User** | An authenticated identity in the system. | Roles: `passenger`, `operator`, `admin`. |
| **Account** | The login identity and profile associated with a user. | Email + password in v1. |
| **Role** | A named set of permissions assigned to a user. | Final permission matrix TBD (Q-012). |
| **Operator** | A railway organization that owns or operates trains, routes, schedules, and fares. | First-class entity even though v1 serves one operator. |
| **Operator staff** | A user with the `operator` role, acting within one operator's scope. | Cross-operator access is prohibited. |
| **Admin** | A platform-level user with broad administrative access. | Actions are audited; MFA required before production unless risk is accepted. |
| **Tenant** | An isolation boundary for operator-owned data. | In v1, there is one operator, but records carry `operatorId`. |
| **Tenant scoping** | Restricting every staff query and mutation to the authenticated user's operator. | Enforced server-side, not by UI visibility. |

---

## Railway domain

| Term | Definition | Notes |
|---|---|---|
| **Station** | A place where trains stop and passengers board, alight, or transfer. | Station codes and attributes TBD. |
| **Route** | An ordered set of stops served by a train between an origin and a destination. | Route rules TBD (Q-005). |
| **Route stop** | One station in a route's sequence, with relative ordering and timing information. | Stop times and dwell rules TBD (Q-005). |
| **Train** | A physical or logical train service that contains coaches and seats. | “100 seats per train” is a v1 capacity constraint; exact semantics TBD (Q-003). |
| **Coach** | A carriage within a train that contains seats or berths. | Coach layout TBD (Q-002). |
| **Seat / berth** | A bookable unit within a coach. | Seat types, numbering, classes, and restrictions TBD (Q-002). |
| **Trip / service / departure** | A specific scheduled run of a train on a route at a date and time. | The canonical inventory scope is TBD (Q-003). “Trip” is used generically in this documentation. |
| **Fare** | The price associated with a journey, seat class, or passenger category. | Fare rules, taxes, discounts, and rounding TBD (Q-004). |
| **Availability** | The set of seats/berths that appear bookable for a trip at a point in time. | Advisory; revalidated inside the booking transaction. |
| **Seat allocation** | The association between a trip, a seat, and a booking that reserves the seat. | At most one **active** allocation per trip/seat. Released on cancellation. |
| **Booking** | A commitment by a passenger to travel on a trip with one or more seats. | Created atomically; has a status and a unique reference. |
| **Booking reference** | A unique, human-readable identifier given to a passenger for a booking. | Also called a PNR in some railway contexts. Format TBD (Q-006). It must not be derived from a sequential internal ID. |
| **Ticket** | The passenger-facing confirmation of a booking. | Content and format TBD (Q-006). |
| **Cancellation** | The act of voiding a booking and releasing its seats. | Policy TBD (Q-001). No monetary refund in v1. |
| **Refund** | Returning money to a passenger after cancellation. | **Out of scope for v1.** |
| **Trip capacity** | The number of bookable seats/berths for a trip. | 100 in v1 as a product constraint; modeled as data. |
| **Booking hold** | A temporary reservation of seats before confirmation. | Existence and duration TBD (Q-011). |
| **Expiry** | Automatic release of an unconfirmed hold. | TBD (Q-011). |

---

## System and engineering

| Term | Definition | Notes |
|---|---|---|
| **Modular monolith** | A single deployable application organized into modules with explicit boundaries. | The v1 architecture style. |
| **Module** | A bounded area of the API that owns its data and exposes a public interface. | See the module catalog in the system overview. |
| **Domain layer** | Business entities, value objects, policies, and ports. | Must not depend on NestJS, Mongoose, or HTTP. |
| **Application layer** | Use cases that orchestrate domain logic and infrastructure. | Transaction boundaries are coordinated here. |
| **Infrastructure layer** | Adapters for MongoDB, external providers, and other I/O. | Implements domain ports. |
| **API layer** | HTTP controllers, authentication context, validation, and response mapping. | No business logic. |
| **Repository** | An abstraction for loading and persisting domain aggregates. | Implemented with Mongoose in infrastructure. |
| **Port** | An interface owned by the domain/application layer and implemented by infrastructure. | Enables testing and provider swaps. |
| **Adapter** | An infrastructure implementation of a port. | For example, a MongoDB repository or notification provider. |
| **Use case** | An application-layer operation that fulfills a user or system goal. | For example, “create booking.” |
| **Aggregate** | A consistency boundary around one or more entities. | For example, a booking and its passengers/allocations. |
| **Invariant** | A condition that must always hold. | For example, no two active allocations for the same trip/seat. |
| **Transaction** | An atomic unit of database work. | Booking and cancellation use multi-document transactions. |
| **Idempotency key** | A client-supplied key that makes a retried request safe to repeat. | Required for booking creation and cancellation. |
| **Outbox** | A collection of pending side effects written in the same transaction as a state change. | Used for notifications. |
| **Domain event** | A record that something meaningful happened in the domain. | In-process in v1; external effects go through the outbox. |
| **Read model** | A denormalized or precomputed view optimized for queries/reporting. | Used when direct aggregate queries are too expensive. |
| **Audit event** | An immutable record of a privileged or state-changing action. | Append-only; retention TBD (Q-013). |
| **Soft delete / archive** | Marking a record inactive instead of physically deleting it. | Required for referenced catalog records. |
| **PII** | Personally identifiable information. | Minimize, protect, and never log unnecessarily. |
| **Problem Details** | A standard JSON error shape (RFC 7807). | Used for API errors with a stable application code. |
| **OpenAPI** | A machine-readable description of the REST API. | Part of the API contract. |
| **Zod** | A TypeScript schema validation library. | Used for boundary validation and OpenAPI-aligned request/response schemas. |
| **UUIDv7** | A time-ordered UUID format used for domain identifiers. | Stored as MongoDB `_id`; not exposed as a public booking reference. |
| **Poisha** | The minor unit of the Bangladeshi taka (BDT). | 1 BDT = 100 poisha. Money is stored as integer poisha. |
| **Asia/Dhaka** | The display and scheduling timezone for the v1 market. | UTC+6, no daylight saving. Instants are stored in UTC. |
| **Vercel** | The hosting platform for the v1 web app and API. | Serverless constraints apply. |
| **MongoDB Atlas** | The managed MongoDB service used as the system of record. | Replica set required for transactions. |
| **Serverless function** | A stateless, event-driven compute unit on Vercel. | No persistent local state, no WebSockets, duration limits. |

---

## Terms that must not be invented

The following concepts are mentioned in the documentation but are **not yet defined** as business rules:

- Cancellation eligibility and fees.
- Refund policy and monetary movement.
- Fare classes, discounts, taxes, and rounding.
- Seat/berth layout, numbering, and restrictions.
- Schedule recurrence and stop-time rules.
- Booking hold and expiry.
- Required passenger identity fields.
- Notification channels, templates, and delivery policy.
- Reporting KPI definitions and exports.
- Data retention and privacy policy.
- Final role permission matrix.

Use the open-question IDs in [V1 Scope and Requirements](scope-v1.md#open-questions) rather than guessing.
