# Domain Model

> **Status:** Proposed · **Owner:** Architecture · **Last updated:** 2026-12-11

This is a **conceptual** model, not a database schema. It defines the entities, relationships, aggregate boundaries, and invariants that the implementation must preserve. Field-level details and business rules remain subject to the open questions.

Related documents:

- [V1 Scope and Requirements](../product/scope-v1.md)
- [Data and Consistency](data-and-consistency.md)
- [ADR-0010: Seat inventory and 100-seat constraint](../decisions/ADR-0010-seat-inventory-and-capacity.md)
- [ADR-0011: Money, time, and identifiers](../decisions/ADR-0011-money-time-identifiers.md)

---

## 1. Conceptual entity map

```mermaid
erDiagram
    OPERATOR ||--o{ OPERATOR_MEMBERSHIP : has
    USER ||--o{ OPERATOR_MEMBERSHIP : holds
    USER ||--o| PASSENGER_PROFILE : has
    OPERATOR ||--o{ STATION : owns
    OPERATOR ||--o{ ROUTE : operates
    OPERATOR ||--o{ TRAIN : operates
    ROUTE ||--o{ ROUTE_STOP : contains
    STATION ||--o{ ROUTE_STOP : appears_in
    ROUTE ||--o{ FARE : priced_by
    TRAIN ||--o{ COACH : contains
    COACH ||--o{ SEAT : contains
    ROUTE ||--o{ TRIP : scheduled_as
    TRAIN ||--o{ TRIP : operates
    TRIP ||--o{ SEAT_ALLOCATION : has
    SEAT ||--o{ SEAT_ALLOCATION : allocated_as
    USER ||--o{ BOOKING : makes
    TRIP ||--o{ BOOKING : booked_on
    BOOKING ||--o{ BOOKING_PASSENGER : includes
    BOOKING ||--o{ SEAT_ALLOCATION : reserves
    BOOKING_PASSENGER ||--o| SEAT_ALLOCATION : assigned
    BOOKING ||--o{ NOTIFICATION_OUTBOX : triggers
    USER ||--o{ AUDIT_EVENT : acts_in

    USER {
        string id PK
        string email
        string role
        string status
    }

    OPERATOR {
        string id PK
        string name
        string status
    }

    OPERATOR_MEMBERSHIP {
        string id PK
        string operatorId FK
        string userId FK
        string staffRole
    }

    PASSENGER_PROFILE {
        string id PK
        string userId FK
        string displayName
    }

    STATION {
        string id PK
        string operatorId FK
        string code
        string name
    }

    ROUTE {
        string id PK
        string operatorId FK
        string code
        string name
    }

    ROUTE_STOP {
        string id PK
        string routeId FK
        string stationId FK
        number sequence
    }

    TRAIN {
        string id PK
        string operatorId FK
        string code
        string name
    }

    COACH {
        string id PK
        string trainId FK
        string code
    }

    SEAT {
        string id PK
        string coachId FK
        string label
        string type
    }

    TRIP {
        string id PK
        string operatorId FK
        string routeId FK
        string trainId FK
        datetime departureAtUtc
        string status
    }

    FARE {
        string id PK
        string routeId FK
        integer amountPoisha
        string currency
        string status
    }

    BOOKING {
        string id PK
        string reference
        string userId FK
        string tripId FK
        string operatorId FK
        string status
        integer totalPoisha
        string currency
    }

    BOOKING_PASSENGER {
        string id PK
        string bookingId FK
        string fullName
        string status
    }

    SEAT_ALLOCATION {
        string id PK
        string tripId FK
        string seatId FK
        string bookingId FK
        string status
        datetime allocatedAt
    }

    NOTIFICATION_OUTBOX {
        string id PK
        string bookingId FK
        string type
        string status
        integer attempts
    }

    AUDIT_EVENT {
        string id PK
        string actorId FK
        string action
        string entityType
        string entityId
        datetime occurredAt
    }
```

**Notes:**

- `FARE` is shown as route-related for conceptual clarity only. The actual fare model (route, class, distance, age, date, or another basis) is TBD (Q-004).
- `TRIP` is the generic term for a scheduled departure. The exact relationship between a physical train, a schedule, and a departure is TBD (Q-003, Q-005).
- `SEAT` attributes such as berth type, class, and numbering are TBD (Q-002).
- `PASSENGER_PROFILE` is the account holder's profile; `BOOKING_PASSENGER` represents a traveler on a specific booking. The distinction and required fields are TBD (Q-007).
- No payment, refund, or invoice entity exists in v1.

---

## 2. Aggregate boundaries

| Aggregate / boundary | Owns | Consistency responsibility |
|---|---|---|
| **Identity** | Users, Better Auth sessions, accounts, verification tokens, role, status | Unique email, Argon2id credential security, session revocation. |
| **Operator** | Operator record, staff membership | Operator scope and staff assignment. |
| **Passenger profile** | Account-holder profile | Profile ownership and permitted fields. |
| **Catalog** | Stations, routes, route stops, trains, coaches, seats, fares | Valid, referenceable catalog data; archival instead of hard delete. |
| **Scheduling** | Trips/service calendars | Valid bookable departures and schedule integrity. |
| **Inventory** | Seat allocations, holds (if approved) | At most one active allocation per trip/seat; release on cancellation. |
| **Booking** | Booking and booking passengers | Booking state, reference uniqueness, passenger snapshots. |
| **Notification outbox** | Pending notification records | At-least-once delivery with idempotent processing. |
| **Audit** | Audit events | Append-only, immutable history. |

### Cross-aggregate coordination

- Creating a booking coordinates the **Booking** and **Inventory** aggregates in one database transaction.
- Cancelling a booking coordinates booking state and allocation release in one transaction.
- The transaction is orchestrated by the booking application service, not by direct cross-module collection access.
- Notifications are recorded in an outbox in the same transaction and delivered after commit.
- Reporting uses read models or bounded queries; it never mutates domain aggregates.

---

## 3. Entity responsibilities

### 3.1 Operator

A railway organization. Even though v1 serves one operator, every operator-owned record carries `operatorId`.

Rules:

- Operator records are managed by admins.
- Staff membership associates a user with an operator.
- Operator scoping is enforced in the application layer and tested.

### 3.2 User and operator membership

A user is an authenticated identity with one role in v1: `passenger`, `operator`, or `admin`.

- Email is unique (normalization rules to be defined).
- Passwords are never stored in plaintext.
- A passenger has a passenger profile.
- An operator user has an operator membership.
- An admin is platform-level and does not require operator membership.
- Exact permission matrix and multi-role behavior are TBD (Q-012).

### 3.3 Passenger profile and booking passenger

- The account holder's profile supports account management.
- A booking passenger is a traveler named on a booking.
- Passenger data minimization and required fields are TBD (Q-007).
- A booking passenger may or may not be the account holder; the rules are TBD.

### 3.4 Catalog

Stations, routes, route stops, trains, coaches, seats, and fares form the reference data for scheduling and booking.

- Referenced records are archived, not hard-deleted.
- Catalog changes are audited.
- Fare and seat-layout rules are TBD (Q-002, Q-004).

### 3.5 Trip

A trip is a scheduled run that can be searched and booked.

- It references a route and a train.
- It has a departure time and a status.
- Its inventory is the set of bookable seats for that trip.
- The relationship between physical train, schedule, and departure is TBD (Q-003, Q-005).

### 3.6 Seat allocation

A seat allocation reserves one seat on one trip for one booking.

- Status is at least `active` or `released` (final state names TBD).
- An active allocation is unique per `(tripId, seatId)`.
- Releasing an allocation on cancellation allows the seat to be booked again.
- Historical allocations are retained for audit and reporting.

### 3.7 Booking

A booking is the passenger's commitment.

Proposed fields:

- Unique booking reference (format TBD, Q-006).
- Account holder (`userId`) and operator (`operatorId`).
- Trip reference and snapshotted trip/route details.
- Status.
- Total amount in poisha and currency (`BDT`), once fare rules exist (Q-004).
- Created/cancelled timestamps.
- Booking passengers and their seat assignments.
- Idempotency key association.
- Audit metadata.

A booking snapshots relevant details so later catalog changes do not rewrite history.

### 3.8 Notification outbox

An outbox record represents a pending external notification.

- Written in the same transaction as the booking/cancellation state change.
- Processed asynchronously.
- Retryable and idempotent.
- Does not block the booking response.
- Provider, channels, templates, and retry policy are TBD (Q-008).

### 3.9 Audit event

An immutable record of a privileged or state-changing action.

- Includes actor, action, entity, timestamp, correlation ID, and a redacted summary.
- Append-only; application code must not update or delete it.
- Retention and access rules are TBD (Q-013).

---

## 4. Booking lifecycle (proposed)

```mermaid
stateDiagram-v2
    [*] --> Confirmed : Booking created without payment
    Confirmed --> Cancelled : Authorized cancellation
    Confirmed --> Expired : Only if hold/expiry is approved (Q-011)
    Cancelled --> [*]
    Expired --> [*]
```

**Important:**

- This lifecycle is **proposed** for the no-payment v1 flow.
- If a booking hold is approved, a `Held`/`Pending` state and expiry transition will be added by ADR.
- Payment-related states are explicitly excluded from v1.
- Cancellation eligibility rules are TBD (Q-001).

---

## 5. Invariants

These invariants must be enforced by code and, where possible, by the database.

| ID | Invariant | Enforcement |
|---|---|---|
| INV-001 | A trip/seat pair has at most one **active** allocation. | Partial unique index plus transaction recheck. |
| INV-002 | A booking reference is unique. | Unique index. |
| INV-003 | A cancelled booking has no active allocations. | Transactional cancellation plus verification tests. |
| INV-004 | A confirmed booking has at least one passenger and one seat allocation. | Domain validation (confirm with product). |
| INV-005 | A booking's total equals the sum of its approved fare components. | Domain calculation once Q-004 is answered. |
| INV-006 | Operator staff can only access their operator's data. | Application-layer scope checks and negative tests. |
| INV-007 | Audit records are append-only. | Repository API and database permissions; no update/delete paths. |
| INV-008 | Booking history is not rewritten by catalog changes. | Snapshot fields on the booking. |
| INV-009 | A notification is never sent inside the booking transaction. | Outbox pattern and architecture tests/review. |
| INV-010 | Money is stored as integer poisha, never floating point. | Value object and schema validation. |

---

## 6. Domain events (initial set)

These are candidate events, not a final contract. Event names and payloads require implementation review.

| Event | Emitted when | Consumers |
|---|---|---|
| `BookingConfirmed` | A booking transaction commits successfully. | Notifications, reporting, audit. |
| `BookingCancelled` | A cancellation transaction commits successfully. | Notifications, reporting, audit. |
| `SeatAllocationReleased` | Seats are released during cancellation. | Inventory/read models. |
| `StaffCatalogChanged` | A staff member changes catalog data. | Audit, reporting cache invalidation. |
| `UserRoleChanged` | An admin changes a user's role. | Audit, authorization cache invalidation if any. |

Domain events are in-process in v1. External side effects go through the outbox.

---

## 7. What is not modeled yet

The following are intentionally absent or incomplete:

- Payment, refund, settlement, and invoice aggregates.
- Loyalty, promotions, and discounts.
- Waitlists and overbooking.
- Group bookings and corporate accounts.
- Seat preferences and restriction rules.
- Real-time seat locks.
- Multi-operator billing and onboarding.
- Detailed reporting read models.

Adding any of these requires a scope update and, if architecturally significant, an ADR.
