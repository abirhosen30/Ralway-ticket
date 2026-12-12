# Domain Business Logic — Railway Ticket Booking System (v1)

> **Status:** Draft for review · **Role:** Railway Domain Analysis · **Last updated:** 2026-12-12
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [SRS (01-requirements.md)](01-requirements.md) · [V1 Scope](product/scope-v1.md) · [Domain Model](architecture/domain-model.md) · [Data & Consistency](architecture/data-and-consistency.md) · [Decision Log](decisions/README.md)

> **Non-invention notice:** Per [AGENTS.md](../AGENTS.md#6-business-rule-non-invention-policy), unresolved business policies are marked `TODO(Q-xxx)` rather than guessed. No payment processing or monetary refunds exist in v1 ([ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md)).

---

## 1. Passenger, Operator, and Admin Workflows

### 1.1 Passenger workflow
Passengers self-serve through the responsive Next.js web application backed by `/api/v1`:

1. **Account access:** Register with email + password (`FR-001`), log in via Better Auth to establish an `httpOnly` session cookie (plus Better Auth JWT support via `cookieCache` / `jwt` plugin per [ADR-0013](decisions/ADR-0013-better-auth-jwt-and-rbac.md)), and manage permitted profile fields. *(Email verification and password reset flows are `TODO(Q-018)`.)*
2. **Journey search:** Search trips by origin station, destination station, and travel date in `Asia/Dhaka` (`FR-004`). Results show advisory availability and fares (`TODO(Q-004)`).
3. **Seat/berth selection:** View the trip's seat map (`100` seats per train modeled as data, `FR-005`) and select available seats (`TODO(Q-002)` for layout/restrictions).
4. **Booking confirmation:** Submit booking with an `Idempotency-Key` and required passenger details (`TODO(Q-007)`). The API atomically validates and allocates seats without payment (`FR-006`), returning a unique public booking reference (`TODO(Q-006)`).
5. **Post-booking management:** View booking history, inspect ticket details (`TODO(Q-006)`), receive transactional notifications (`TODO(Q-008)`), and cancel eligible bookings to release seats without refund (`FR-007`, `TODO(Q-001)`).

```mermaid
flowchart TD
    Start(["Passenger visits web app"]) --> Search["Search trips (origin, destination, Asia/Dhaka date)"]
    Search --> AuthCheck{"Authenticated?"}
    AuthCheck -- "No" --> Auth["Register / Log in (Better Auth session cookie + JWT)"]
    Auth --> SeatMap
    AuthCheck -- "Yes" --> SeatMap["View seat map (advisory availability)"]
    SeatMap --> Select["Select seat(s) & enter passenger details TODO(Q-007)"]
    Select --> Submit["POST /api/v1/bookings + Idempotency-Key"]
    Submit --> TxResult{"Atomic TX result?"}
    TxResult -- "409 Seat conflict" --> SeatMap
    TxResult -- "201 Confirmed" --> Confirm["Show booking reference (no payment in v1)"]
    Confirm --> Notify["Async outbox notification TODO(Q-008)"]
    Confirm --> CancelReq["Optional: Request cancellation TODO(Q-001)"]
    CancelReq --> CancelTx["POST /api/v1/bookings/{id}/cancel + Idempotency-Key"]
    CancelTx --> Released["Seats released atomically; no-refund notice shown"]
```

### 1.2 Operator staff and Admin workflows
Although v1 serves a single railway operator, every staff action is scoped by `operatorId` (`ADR-0006`), and platform administration is isolated to `admin` (`FR-002`, `FR-011`).

```mermaid
flowchart LR
    subgraph Admin["Admin (Platform-wide, audited)"]
        A1["Create / manage Operator records"] --> A2["Provision / assign staff roles & operator memberships"]
        A2 --> A3["Review immutable audit events"]
    end

    subgraph Operator["Operator Staff (Scoped to assigned operatorId)"]
        O1["Manage catalog: Stations, Routes, RouteStops"] --> O2["Manage fleet: Trains, Coaches, Seats (100 seats as data)"]
        O2 --> O3["Define Fares TODO(Q-004)"]
        O3 --> O4["Publish scheduled Trips / ServiceCalendars TODO(Q-005)"]
        O4 --> O5["View operator bookings & handle cancellations TODO(Q-012)"]
        O5 --> O6["View scoped operational reports TODO(Q-010)"]
    end

    A2 -.->|"Enables staff access"| O1
```

* **Operator constraints:** Staff cannot access another operator's records; client-supplied `operatorId` values are ignored in favor of authenticated `operator_memberships`.
* **Pending permissions (`TODO(Q-012)`):** Whether `operator` staff can create bookings on behalf of walk-in passengers, override passenger cancellation cut-offs, or read `audit_events` is unresolved.
* **Admin safeguards:** MFA for `admin` and `operator` accounts is required before production launch unless risk is formally accepted (`TODO(Q-018)`). Protection against removing the last `admin` is mandatory (`TODO(Q-012)`).

---

## 2. Train, Route, and Schedule Management

### 2.1 Domain hierarchy and ownership
All catalog and scheduling entities are owned by `catalog` and `scheduling` modules respectively ([system-overview.md](architecture/system-overview.md#5-module-catalog)) and carry `operatorId` on top-level aggregates:

* **Stations & Routes:** A `Route` belongs to an `Operator` and contains an ordered sequence of `RouteStop` entries referencing `Station` records. Unique indexes on `(operatorId, code)` prevent duplicate natural codes per operator.
* **Fleet (`Train` → `Coach` → `Seat`):** A `Train` contains `Coach` records, which contain `Seat` (or berth) records. V1 constrains trains to **100 seats**, modeled as data rather than hardcoded (`ADR-0010`).
* **Fares (`Fare`):** Associated with catalog routes/classes (`TODO(Q-004)` for exact pricing dimensions, taxes, discounts, and integer `poisha` rounding).
* **Schedules (`Trip` / `ServiceCalendar`):** A `Trip` represents a specific scheduled run of a `Train` on a `Route` with a UTC `departureAtUtc` converted from `Asia/Dhaka` schedule definitions (`ADR-0011`).

### 2.2 Catalog archival and trip lifecycle
* **No hard deletes on referenced records:** Once a `Station`, `Route`, `Train`, `Coach`, `Seat`, or `Fare` is referenced by trips or bookings, it may only be **archived** (`AGENTS.md` §5.9).
* **Historical snapshot protection (`INV-008`):** Updating or archiving catalog records never alters past or existing `Booking` snapshots.

```mermaid
stateDiagram-v2
    [*] --> Draft : Staff defines trip (Route, Train, Schedule)
    Draft --> Bookable : Staff publishes trip (capacity validated)
    Bookable --> Closed : Departure cut-off reached TODO(Q-005)
    Bookable --> DisruptionPending : Staff cancels or reschedules TODO(Q-019)
    Closed --> Completed : Departure occurred
    DisruptionPending --> CancelledTrip : Existing bookings handled TODO(Q-019)
    Draft --> Archived : Discarded before publishing
    Completed --> Archived : Historical retention
    CancelledTrip --> Archived
```

### 2.3 Unresolved catalog & schedule rules
* `TODO(Q-002)`: Coach count, berth/seat types, numbering, classes, and booking restrictions.
* `TODO(Q-003)`: Whether 100 seats applies per scheduled trip/departure (`A-001`), per physical train, or per schedule template.
* `TODO(Q-004)`: Fare calculation model (route vs segment vs class vs age, discounts, VAT/taxes, rounding).
* `TODO(Q-005)`: Route stop timing, recurrence calendars, boarding/alighting cut-offs, and **whole-trip vs. segment-based inventory**.
* `TODO(Q-019)` *(proposed)*: Policy for existing confirmed bookings when staff cancels or reschedules a `Bookable` trip.

---

## 3. Seat Allocation and Availability

### 3.1 Advisory availability vs. authoritative allocation
1. **Advisory reads (`FR-004`, `FR-005`):** Journey search and seat-map queries calculate availability by comparing the trip's configured `Seat` inventory against currently `Active` records in `seat_allocations`. Results are **advisory** and carry no lock.
2. **Authoritative writes (`FR-006`):** Inside the booking transaction, the `inventory` module re-reads trip bookability and seat validity, then inserts `seat_allocations` records.
3. **Database-enforced exclusivity (`INV-001`):** A **partial unique index** on `seat_allocations` (`{ tripId: 1, seatId: 1 }` where `status: "active"`) guarantees at the database engine level that no seat on a trip can have two active allocations simultaneously.

> **Critical dependency (`TODO(Q-005)`):** If intermediate segment booking (`A → B` and `B → C` on the same seat during one trip) is required, the uniqueness model must shift from `(tripId, seatId)` to non-overlapping `(tripId, seatId, segmentRange)` validation. Until `Q-005` is answered, whole-trip allocation is assumed as the baseline conceptual design.

### 3.2 Seat allocation state transitions

```mermaid
stateDiagram-v2
    [*] --> Active : Booking transaction commits (or Hold if Q-011 approved)
    Active --> Released : Booking cancelled atomically (INV-003)
    Active --> Expired : Hold TTL elapsed without confirmation TODO(Q-011)
    Released --> [*] : Seat immediately eligible for new Active allocation
    Expired --> [*] : Seat immediately eligible for new Active allocation
```

* Releasing an allocation marks the historical `seat_allocations` document as `Released` (or `Expired`), preserving audit/reporting history while removing it from the partial unique index filter so the same `(tripId, seatId)` can be allocated to a future booking.

---

## 4. Booking and Payment Lifecycles

### 4.1 Payment lifecycle status in v1
**There is no payment lifecycle in v1.** Per `scope-v1.md` §1 & §3 and [ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md):
* No payment gateway, payment state machine (`PendingPayment`, `Authorized`, `Captured`, `Refunded`), card fields, or reconciliation exists.
* If fare rules (`Q-004`) are defined, bookings compute and snapshot `totalPoisha` (integer `BDT` minor units) for display/reporting only, without collecting online payment.

### 4.2 Booking lifecycle state transitions

```mermaid
stateDiagram-v2
    [*] --> Held : Only if temporary hold approved TODO(Q-011)
    [*] --> Confirmed : Immediate confirmation without payment (default v1)
    Held --> Confirmed : User confirms within hold window TODO(Q-011)
    Held --> Expired : Hold window expires before confirmation TODO(Q-011)
    Confirmed --> Cancelled : Authorized cancellation TODO(Q-001)
    Cancelled --> [*]
    Expired --> [*]
```

### 4.3 Atomic booking creation flow
All state mutations in booking creation commit in **one MongoDB multi-document transaction** (`ADR-0004`, `NFR-018`):

```mermaid
sequenceDiagram
    autonumber
    actor P as Passenger
    participant API as NestJS API
    participant Idem as Idempotency Store
    participant B as Bookings Service
    participant I as Inventory Service
    participant DB as MongoDB Atlas (Replica Set)

    P->>API: POST /api/v1/bookings (Better Auth session/JWT, Idempotency-Key)
    API->>API: Authenticate, authorize, validate Zod schema
    API->>Idem: Check (actorId, "create_booking", Idempotency-Key)
    alt Key exists with same payload hash
        Idem-->>API: Return stored response (replay)
        API-->>P: Original 201 / error response
    else Key exists with different payload hash
        API-->>P: 409 / 422 Idempotency payload mismatch
    else New key
        API->>B: Execute CreateBooking
        B->>DB: Start multi-document transaction
        B->>I: Revalidate trip bookable & seats belong to trip
        I->>DB: Insert active seat_allocations (partial unique index)
        alt Duplicate key error (11000)
            DB-->>B: Abort transaction
            B-->>API: 409 Conflict (seat already allocated)
            API-->>P: RFC 7807 Conflict (reselect seats)
        else Allocations succeed
            B->>DB: Insert booking (snapshot) + booking_passengers
            B->>DB: Insert audit_event + notification_outbox + idempotency_key
            DB-->>B: Commit transaction
            B-->>API: Booking reference (TODO Q-006)
            API-->>P: 201 Created (no payment required)
        end
    end
    Note over DB: Async worker processes notification_outbox after commit
```

---

## 5. Reservation Expiration

**Current status: Unresolved (`TODO(Q-011)`).** No hold duration or automatic expiration rule is approved.

Two mutually exclusive models exist depending on the product owner's answer to `Q-011`:

| Model | Behavior | Inventory & background-job implications |
|---|---|---|
| **Option A: Immediate confirmation (no holds)** | Selecting seats in the UI is advisory only; submitting `POST /api/v1/bookings` immediately creates a `Confirmed` booking. | Zero hold timers, zero expiry background jobs, simpler state machine (`Confirmed` / `Cancelled`), higher likelihood of `409 Conflict` at submission if two users pick the same seat slowly. |
| **Option B: Temporary hold + expiration** | Entering checkout creates a `Held` booking with an `expiresAtUtc` timestamp and active `seat_allocations` holding the seat. | Requires an approved hold duration (`Q-011`), a periodic expiry job (e.g., Vercel Cron / worker) to transition overdue `Held` → `Expired` and release `seat_allocations` atomically, plus handling race conditions when a user confirms right as the expiry job runs. |

**Mandatory rule if Option B is chosen:** Expiry cleanup must run atomically (`Held` → `Expired` + release `seat_allocations` + `audit_events` only if still `Held` and `nowUtc >= expiresAtUtc`), never delete historical records, and remain idempotent under overlapping cron invocations.

---

## 6. Cancellation and Refunds

### 6.1 Refund exclusion in v1
**There are no monetary refunds in v1.** Cancellation releases reserved seats and transitions the booking state; API responses and UI confirmations must explicitly state that no monetary refund is issued (`FR-007`).

### 6.2 Atomic cancellation workflow
1. **Authorization & scope check:** Verify the caller is permitted to cancel (`passenger` owns `booking.userId`, or `operator` matches `booking.operatorId` if permitted under `Q-012`, or `admin`).
2. **Policy & state check (`TODO(Q-001)`):** Verify booking is `Confirmed` (not already `Cancelled` or `Expired`) and satisfies approved cancellation eligibility/cut-off rules.
3. **Single transaction (`NFR-019`):**
   - Update `bookings.status` → `Cancelled` (with `cancelledAtUtc` and actor metadata).
   - Update all `active` `seat_allocations` for that `bookingId` → `Released` (`INV-003`).
   - Append `audit_events` record and enqueue `notification_outbox` event (`BookingCancelled`).
   - Persist `idempotency_keys` completion record.

```mermaid
sequenceDiagram
    autonumber
    actor U as Passenger / Staff
    participant API as NestJS API
    participant B as Bookings Service
    participant I as Inventory Service
    participant DB as MongoDB Atlas

    U->>API: POST /api/v1/bookings/{id}/cancel (Idempotency-Key)
    API->>API: Auth, IDOR/operator-scope check, Idempotency check
    API->>B: CancelBooking
    B->>DB: Start transaction
    B->>DB: Load booking & verify status + policy TODO(Q-001)
    alt Already cancelled or ineligible
        B-->>API: Abort -> 409 / 422
    else Eligible
        B->>DB: Mark booking Cancelled
        B->>I: Release active seat_allocations -> Released
        B->>DB: Insert audit_event + notification_outbox + idempotency_key
        DB-->>B: Commit
        B-->>API: 200 OK (with explicit no-refund notice)
    end
```

### 6.3 Unresolved cancellation rules (`TODO(Q-001)`)
* **Cut-off window:** How close to `departureAtUtc` (in `Asia/Dhaka` or UTC) a passenger may self-cancel.
* **Partial cancellation:** Whether individual seats/passengers on a multi-seat booking can be cancelled independently, or only whole-booking cancellation is supported in v1.
* **Staff override & no-show:** Whether `operator`/`admin` can cancel past cut-off or mark no-shows, and whether cancellation fees apply (noting no payment/refund exists in v1).

---

## 7. Concurrent Booking and Failure Scenarios

| Scenario | Trigger | System behavior & invariants preserved |
|---|---|---|
| **Simultaneous booking of same seat** | Request A and Request B pass advisory search and attempt to insert `seat_allocations` for `(T1, S1)` concurrently. | MongoDB partial unique index rejects the second insert (`E11000`). The losing transaction aborts with zero persisted booking/audit/outbox rows and returns `409 Conflict` so the user reselects. |
| **Multi-seat partial overlap** | Booking 1 requests `[S1, S2]`; Booking 2 concurrently requests `[S2, S3]`. | If Booking 1 commits first, Booking 2 hits duplicate key on `S2` and aborts **entirely** (`S3` is never left orphaned/allocated). |
| **Network timeout + client retry** | Client submits booking/cancellation, server commits, response is lost in transit, client retries with same `Idempotency-Key`. | Idempotency store matches `(actorId, operation, key)` + payload hash and replays the original response without duplicating bookings or allocations. |
| **Idempotency key reuse with altered payload** | Client sends the same `Idempotency-Key` with different seats or trip ID. | Server rejects (`409` or `422`) without executing the transaction. |
| **Concurrent duplicate idempotent requests** | Two identical requests with the same `Idempotency-Key` arrive simultaneously. | Unique index `(actorId, operation, key)` prevents double execution; one proceeds and the concurrent duplicate resolves deterministically (replay once committed or `409` conflict-in-progress). |
| **MongoDB `TransientTransactionError`** | Write conflict or primary step-down during transaction execution. | Application retries the **entire transaction** with bounded backoff; if retries exhaust, returns `503` with correlation ID and zero partial writes. |
| **MongoDB `UnknownTransactionCommitResult`** | Network blip occurs while `commitTransaction` response is in flight. | Bounded retry/re-read by idempotency key or booking reference verifies whether commit succeeded before returning an error or replaying. |
| **MongoDB Atlas unavailable** | Cluster unreachable or replica set has no primary. | Booking and cancellation fail closed (`503`); no unconfirmed booking reference is issued (`NFR-003`). |
| **Notification provider failure** | Email/SMS provider times out or returns 5xx. | Booking remains `Confirmed`. `notification_outbox` increments `attempts`, schedules retry with backoff, and moves poison rows to failed + alert after bounded attempts (`ADR-0007`). |
| **Missed/overlapping Cron runs** | Vercel Cron delays or triggers two outbox worker runs concurrently. | Worker claims rows atomically via `findOneAndUpdate`; missed runs are caught up on next execution, and backlog triggers operational alerts. |
| **Stale catalog or archived trip** | Staff archives a trip/route/train while passenger has the seat map open. | Booking transaction re-reads trip/catalog state inside the transaction and fails with `422`/`404`, preventing bookings on unbookable trips. |

---

## 8. Consolidated Unresolved Business Rules (`TODO(Q-xxx)`)

Implementation of the dependent domain rules below is blocked until answered in [scope-v1.md](product/scope-v1.md#8-open-questions):

| Question ID | Unresolved domain rule | Blocked domain logic |
|---|---|---|
| **Q-001** | Cancellation eligibility, cut-off window, partial cancellation, no-show handling | Cancellation policy guard in `bookings` |
| **Q-002** | Coach count, seat/berth types, numbering, classes, selection restrictions | `catalog` validation, seat-map rules, max seats per booking |
| **Q-003** | Scope of "100 seats per train" (per departure vs physical train vs schedule) | `scheduling` / `inventory` capacity invariant |
| **Q-004** | Fare model, pricing tiers, discounts, taxes, rounding | Fare calculation service (`totalPoisha`) |
| **Q-005** | Route stop timing, recurrence calendars, **whole-trip vs. segment inventory** | `scheduling` model & `seat_allocations` unique key design |
| **Q-006** | Public booking reference (PNR) format and ticket content | Reference generator & confirmation payload |
| **Q-007** | Mandatory passenger fields, validation, and identity rules | `booking_passengers` schema & validation |
| **Q-008** | Notification channels, provider, templates, triggers, retry policy | `notifications` adapter & outbox templates |
| **Q-009** | UI languages (Bengali, English, both) and default locale | `i18n` formatting & notification templates |
| **Q-010** | Operational KPIs, filters, export formats | `reporting` read models |
| **Q-011** | Existence and duration of booking hold / expiry timer | `Held` state, expiry cron job, and allocation release |
| **Q-012** | Final operator/admin permission matrix (walk-in booking, audit viewing, last-admin rule) | `identity` / application-layer RBAC policies |
| **Q-013** | Retention/TTL for bookings, audit events, outbox, `idempotency_keys`, PII deletion | TTL indexes & archival/deletion jobs |
| **Q-016** | Real-time seat availability expectation vs request-time revalidation | Seat-map polling/refresh UX |
| **Q-018** | Email verification, password reset, privileged MFA scope | `identity` auth flows |
| **Q-019** *(proposed)* | Staff cancellation/rescheduling impact on existing confirmed bookings | Trip disruption workflow & bulk cancellation/notification |
