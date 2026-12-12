# MongoDB Database Design — Railway Ticket Booking System (v1)

> **Status:** Proposed for review · **Role:** Database Architecture · **Last updated:** 2026-12-12
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [Data & Consistency](architecture/data-and-consistency.md) · [Domain Model](architecture/domain-model.md) · [Business Logic](02-business-logic.md) · [Architecture](03-architecture.md) · [ADR-0004](decisions/ADR-0004-mongodb-and-transactions.md) · [ADR-0011](decisions/ADR-0011-money-time-identifiers.md) · [ADR-0013](decisions/ADR-0013-better-auth-jwt-and-rbac.md)

---

## 1. Database Topology & Core Principles

1. **System of record:** MongoDB Atlas (replica set) in preview/production; local Docker MongoDB replica set for development and concurrency tests (`ADR-0004`). One logical database per environment.
2. **Module collection ownership:** Each collection is owned by exactly one NestJS module (with Better Auth collections managed through `@better-auth/mongo-adapter` inside the `identity` module boundary). No cross-module collection reads/writes.
3. **Identifiers (`ADR-0011`):** Every document `_id` is an application-generated **UUIDv7** `string` (never `ObjectId` and never exposed as a public booking reference).
4. **Money & time (`ADR-0011`):** Money is stored as integer **poisha** (`int` / `long`, currency `"BDT"`, never float/double). All timestamps are **UTC** `date` values; `Asia/Dhaka` schedule dates are stored explicitly as `YYYY-MM-DD` strings with timezone context.
5. **Tenancy (`ADR-0006`):** All operator-owned collections carry `operatorId`, and natural-key unique indexes are scoped by `(operatorId, ...)`.
6. **Concurrency & lifecycle:** Mutable aggregates carry an integer `version` field for optimistic concurrency (`AGENTS.md` §9). Referenced catalog records use `archivedAtUtc` / `status: "archived"` (never hard-deleted).
7. **No speculative payment fields (`AGENTS.md` §10):** Per [ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md), v1 has **no online payments or refunds**—no card or gateway fields are modeled.
8. **Schema enforcement:** Mongoose uses `strict: true`; critical collections enforce MongoDB `$jsonSchema` validators (`validationLevel: "strict"`, `validationAction: "error"`). `autoIndex` is disabled in production; indexes and migrations run via versioned scripts.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    operators ||--o{ operator_memberships : "has staff"
    users ||--o{ operator_memberships : "assigned to"
    users ||--o| passenger_profiles : "owns"
    operators ||--o{ stations : "owns"
    operators ||--o{ routes : "operates"
    routes ||--o{ route_stops : "ordered stops"
    stations ||--o{ route_stops : "referenced by"
    operators ||--o{ trains : "owns"
    trains ||--o{ coaches : "contains"
    coaches ||--o{ seats : "contains"
    operators ||--o{ fares : "prices"
    routes ||--o{ fares : "priced for"
    operators ||--o{ trips : "schedules"
    routes ||--o{ trips : "runs on"
    trains ||--o{ trips : "assigned to"
    service_calendars ||--o{ trips : "generates (Q-005)"
    trips ||--o{ seat_allocations : "locks seats"
    seats ||--o{ seat_allocations : "allocated in"
    users ||--o{ bookings : "places"
    trips ||--o{ bookings : "booked for"
    bookings ||--o{ booking_passengers : "lists"
    bookings ||--o{ seat_allocations : "owns"
    bookings ||--o{ notification_outbox : "enqueues"
    users ||--o{ audit_events : "actor"
```

---

## 3. Collection Catalog

> Fields marked `TODO(Q-xxx)` represent unresolved business rules whose final constraints depend on product-owner sign-off. Better Auth collections (`users`, `sessions`, `accounts`, `verifications`, `jwks`, `two_factors`) are managed via `@better-auth/mongo-adapter` inside the `identity` module boundary ([ADR-0013](decisions/ADR-0013-better-auth-jwt-and-rbac.md)).

### 3.1 `identity` & `operators` & `passengers`

| Collection | Owner | Key fields (types & rules) |
|---|---|---|
| **`users`** | `identity` | `_id` (UUIDv7), `email` (lowercased, trimmed, unique), `emailVerified` (bool), `name` (string), `role` (`"passenger" \| "operator" \| "admin"`), `status` (`"active" \| "disabled" \| "pending_verification"`), `banned` (bool, Better Auth `admin` plugin), `twoFactorEnabled` (bool, `TODO(Q-018)`), `version` (int), `createdAt` / `updatedAt` (UTC dates) |
| **`sessions`** | `identity` | `_id` (UUIDv7), `userId` (UUIDv7), `token` (unique session token), `expiresAt` (UTC date), `ipAddress` / `userAgent` (nullable), `impersonatedBy` (nullable), `createdAt` / `updatedAt` (UTC dates) |
| **`accounts`** | `identity` | `_id` (UUIDv7), `userId` (UUIDv7), `accountId` (string), `providerId` (`"credential"`), `password` (Argon2id hash string), `createdAt` / `updatedAt` (UTC dates) |
| **`verifications`** | `identity` | `_id` (UUIDv7), `identifier` (string), `value` (hashed/signed verification value), `expiresAt` (UTC date), `createdAt` / `updatedAt` (UTC dates, `TODO(Q-018)`) |
| **`jwks`** | `identity` | `_id` (UUIDv7), `publicKey` (string), `privateKey` (encrypted string), `createdAt` (UTC date — Better Auth `jwt` plugin) |
| **`two_factors`** | `identity` | `_id` (UUIDv7), `userId` (UUIDv7), `secret` (encrypted TOTP secret), `backupCodes` (hashed backup codes, `TODO(Q-018)`) |
| **`operators`** | `operators` | `_id` (UUIDv7), `code` (unique uppercase slug), `name` (string), `status` (`"active" \| "archived"`), `version` (int), `createdAtUtc` (date), `updatedAtUtc` (date), `archivedAtUtc` (date \| null) |
| **`operator_memberships`** | `operators` | `_id` (UUIDv7), `operatorId` (UUIDv7), `userId` (UUIDv7), `staffRole` (`string`, `TODO(Q-012)`), `status` (`"active" \| "revoked"`), `createdAtUtc` (date), `updatedAtUtc` (date) |
| **`passenger_profiles`** | `passengers` | `_id` (UUIDv7), `userId` (UUIDv7, unique), `fullName` (string), `phone` (string \| null, `TODO(Q-007)`), `preferredLocale` (`"en" \| "bn"`, `TODO(Q-009)`), `version` (int), `createdAtUtc` (date), `updatedAtUtc` (date) |

### 3.2 `catalog` & `scheduling`

| Collection | Owner | Key fields (types & rules) |
|---|---|---|
| **`stations`** | `catalog` | `_id` (UUIDv7), `operatorId` (UUIDv7), `code` (string, unique with `operatorId`), `name` (string), `nameBn` (string \| null, `TODO(Q-009)`), `timezone` (`"Asia/Dhaka"`), `status` (`"active" \| "archived"`), `version` (int), `createdAtUtc`, `archivedAtUtc` |
| **`routes`** | `catalog` | `_id` (UUIDv7), `operatorId` (UUIDv7), `code` (string, unique with `operatorId`), `name` (string), `originStationId` (UUIDv7), `destinationStationId` (UUIDv7), `stopCount` (int ≥ 2), `status` (`"active" \| "archived"`), `version` (int), `createdAtUtc`, `archivedAtUtc` |
| **`route_stops`** | `catalog` | `_id` (UUIDv7), `operatorId` (UUIDv7), `routeId` (UUIDv7), `stationId` (UUIDv7), `sequence` (int ≥ 0, unique with `routeId`), `arrivalOffsetMinutes` (int \| null), `departureOffsetMinutes` (int \| null), `distanceKm` (number \| null, `TODO(Q-004/Q-005)`), `boardingAllowed` (bool), `alightingAllowed` (bool) |
| **`trains`** | `catalog` | `_id` (UUIDv7), `operatorId` (UUIDv7), `code` (string, unique with `operatorId`), `name` (string), `configuredSeatCount` (int, data-driven `100` in v1, `TODO(Q-003)`), `status` (`"active" \| "archived"`), `version` (int), `createdAtUtc`, `archivedAtUtc` |
| **`coaches`** | `catalog` | `_id` (UUIDv7), `operatorId` (UUIDv7), `trainId` (UUIDv7), `code` (string, unique with `trainId`), `sequence` (int), `seatClass` (`string`, `TODO(Q-002)`), `seatCount` (int), `status` (`"active" \| "archived"`) |
| **`seats`** | `catalog` | `_id` (UUIDv7), `operatorId` (UUIDv7), `trainId` (UUIDv7), `coachId` (UUIDv7), `seatNumber` (string, unique with `coachId`), `berthType` (`string`, `TODO(Q-002)`), `status` (`"active" \| "archived"`) |
| **`fares`** | `catalog` | `_id` (UUIDv7), `operatorId` (UUIDv7), `routeId` (UUIDv7), `fromStopSequence` (int \| null, `TODO(Q-004)`), `toStopSequence` (int \| null), `seatClass` (`string`, `TODO(Q-002)`), `baseAmountPoisha` (int ≥ 0), `currency` (`"BDT"`), `effectiveFromUtc` (date), `effectiveToUtc` (date \| null), `status` (`"active" \| "archived"`), `version` (int) |
| **`service_calendars`** | `scheduling` | `_id` (UUIDv7), `operatorId` (UUIDv7), `routeId` (UUIDv7), `trainId` (UUIDv7), `departureTimeDhaka` (`"HH:mm"`), `daysOfWeek` (int[], `TODO(Q-005)`), `validFromDhaka` (`YYYY-MM-DD`), `validToDhaka` (`YYYY-MM-DD`), `status` (`"active" \| "archived"`) |
| **`trips`** | `scheduling` | `_id` (UUIDv7), `operatorId` (UUIDv7), `routeId` (UUIDv7), `trainId` (UUIDv7), `calendarId` (UUIDv7 \| null), `serviceDateDhaka` (`YYYY-MM-DD`), `departureAtUtc` (date), `capacity` (int, `100` in v1 modeled as data), `status` (`"draft" \| "bookable" \| "closed" \| "completed" \| "cancelled" \| "archived"`), `stops` (embedded ordered stop summary for indexed multi-station search — see §4.1), `version` (int), `createdAtUtc`, `updatedAtUtc` |

### 3.3 `inventory`, `bookings`, `notifications`, `audit`, `platform`

| Collection | Owner | Key fields (types & rules) |
|---|---|---|
| **`seat_allocations`** | `inventory` | `_id` (UUIDv7), `operatorId` (UUIDv7), `tripId` (UUIDv7), `seatId` (UUIDv7), `bookingId` (UUIDv7), `fromStopSequence` (int), `toStopSequence` (int), `legIndexes` (`int[]` — critical for atomic non-overlapping segment locking, §4.2), `status` (`"held" \| "active" \| "released" \| "expired"`), `expiresAtUtc` (date \| null, `TODO(Q-011)`), `allocatedAtUtc` (date), `releasedAtUtc` (date \| null) |
| **`bookings`** | `bookings` | `_id` (UUIDv7), `reference` (unique non-sequential public PNR, `TODO(Q-006)`), `operatorId` (UUIDv7), `userId` (UUIDv7), `tripId` (UUIDv7), `fromStopSequence` (int), `toStopSequence` (int), `status` (`"held" \| "confirmed" \| "cancelled" \| "expired"`), `totalPoisha` (int ≥ 0, `TODO(Q-004)`), `currency` (`"BDT"`), `expiresAtUtc` (date \| null, `TODO(Q-011)`), `confirmedAtUtc` (date \| null), `cancelledAtUtc` (date \| null), `cancellationReason` (string \| null), `snapshot` (immutable trip/route/station/fare snapshot), `idempotencyKeyId` (UUIDv7), `version` (int), `schemaVersion` (int), `createdAtUtc`, `updatedAtUtc` |
| **`booking_passengers`** | `bookings` | `_id` (UUIDv7), `operatorId` (UUIDv7), `bookingId` (UUIDv7), `seatId` (UUIDv7), `seatLabelSnapshot` (string), `coachCodeSnapshot` (string), `farePoisha` (int ≥ 0), `fullName` (string), `identityFields` (object, `TODO(Q-007)`), `status` (`"active" \| "cancelled"`) |
| **`notification_outbox`** | `notifications` | `_id` (UUIDv7), `operatorId` (UUIDv7), `bookingId` (UUIDv7), `eventId` (UUIDv7, unique), `eventType` (`"BookingConfirmed" \| "BookingCancelled"`), `channel` (`string`, `TODO(Q-008)`), `templateKey` (string), `payloadRef` (minimal non-PII/bounded reference), `status` (`"pending" \| "processing" \| "sent" \| "failed"`), `attempts` (int ≥ 0), `nextAttemptAtUtc` (date), `lockedUntilUtc` (date \| null), `lastErrorCode` (string \| null), `sentAtUtc` (date \| null), `createdAtUtc` |
| **`notification_templates`** | `notifications` | `_id` (UUIDv7), `operatorId` (UUIDv7 \| null), `templateKey` (string), `channel` (`string`, `TODO(Q-008)`), `locale` (`"en" \| "bn"`, `TODO(Q-009)`), `version` (int), `status` (`"active" \| "archived"`) |
| **`audit_events`** | `audit` | `_id` (UUIDv7), `operatorId` (UUIDv7 \| null), `actorId` (UUIDv7 \| null), `actorRole` (string), `action` (string), `entityType` (string), `entityId` (UUIDv7), `correlationId` (string), `redactedSummary` (object, zero secrets/raw PII), `occurredAtUtc` (date) |
| **`idempotency_keys`** | `platform` | `_id` (UUIDv7), `actorId` (UUIDv7), `operation` (`"create_booking" \| "cancel_booking"`), `key` (string), `requestHash` (SHA-256 hex of normalized payload), `status` (`"in_progress" \| "completed"`), `responseStatus` (int \| null), `responseBody` (object \| null), `createdAtUtc` (date), `expiresAtUtc` (date \| null, TTL only after `Q-013`) |

---

## 4. Priority Deep Dives & Representative JSON Documents

### 4.1 Multi-station train journeys (`trips` + `route_stops`)
Searching by `(originStationId, destinationStationId, serviceDateDhaka)` cannot join across `route_stops` at query time on high-traffic search endpoints without hurting p95 latency (`NFR-006`).

**Critical decision:** `route_stops` remains the catalog source of truth, while each published `trips` document embeds a compact, ordered `stops` array with each stop's `stationId`, `sequence`, UTC timestamp, and boarding/alighting flags, plus `stopStationIds` for fast multikey index filtering.

```json
{
  "_id": "019b12a0-4e80-7c10-9a11-3d9c8e1a0001",
  "operatorId": "019b1200-0001-7000-8000-000000000001",
  "routeId": "019b1210-0002-7000-8000-000000000010",
  "trainId": "019b1220-0003-7000-8000-000000000020",
  "serviceDateDhaka": "2026-12-20",
  "departureAtUtc": "2026-12-20T01:00:00.000Z",
  "capacity": 100,
  "status": "bookable",
  "stopStationIds": [
    "019b1100-0001-7000-8000-000000000101",
    "019b1100-0001-7000-8000-000000000102",
    "019b1100-0001-7000-8000-000000000103"
  ],
  "stops": [
    {
      "sequence": 0,
      "stationId": "019b1100-0001-7000-8000-000000000101",
      "stationCode": "DAC",
      "departureAtUtc": "2026-12-20T01:00:00.000Z",
      "boardingAllowed": true,
      "alightingAllowed": false
    },
    {
      "sequence": 1,
      "stationId": "019b1100-0001-7000-8000-000000000102",
      "stationCode": "BBJ",
      "arrivalAtUtc": "2026-12-20T02:45:00.000Z",
      "departureAtUtc": "2026-12-20T02:50:00.000Z",
      "boardingAllowed": true,
      "alightingAllowed": true
    },
    {
      "sequence": 2,
      "stationId": "019b1100-0001-7000-8000-000000000103",
      "stationCode": "CGP",
      "arrivalAtUtc": "2026-12-20T06:30:00.000Z",
      "boardingAllowed": false,
      "alightingAllowed": true
    }
  ],
  "version": 1,
  "schemaVersion": 1,
  "createdAtUtc": "2026-12-11T17:00:00.000Z",
  "updatedAtUtc": "2026-12-11T17:00:00.000Z"
}
```

**Query pattern:** Query `trips` on `{ status: "bookable", serviceDateDhaka: "2026-12-20", stopStationIds: { $all: [originId, destId] } }`, then verify in the bounded result set that `originStop.sequence < destStop.sequence` and `boardingAllowed`/`alightingAllowed` hold.

---

### 4.2 Seat inventory per journey & route segment (`seat_allocations`)

A naive unique index on `(tripId, seatId, fromStopSequence, toStopSequence)` **fails** to prevent overlapping segment bookings (`0 → 2` and `1 → 3` would both insert!).

**Critical decision — Multikey Leg-Expansion Unique Index:**
Model each consecutive stop-to-stop leg by its starting stop sequence (`legIndex = 0` for `stop 0 → stop 1`, `legIndex = 1` for `stop 1 → stop 2`, etc.). Every `seat_allocations` document stores `legIndexes: [fromStopSequence ... toStopSequence - 1]`:
- If whole-trip inventory is chosen (`Q-005`), every booking simply uses `fromStopSequence: 0, toStopSequence: maxStop, legIndexes: [0]` (single trip-wide leg).
- If segment-based inventory is chosen (`Q-005`), booking `stop 0 → stop 2` sets `legIndexes: [0, 1]`.

MongoDB's **multikey partial unique index** on `{ tripId: 1, seatId: 1, legIndexes: 1 }` with `partialFilterExpression: { status: { $in: ["held", "active"] } }` enforces atomic non-overlap at the storage engine level:

```mermaid
flowchart LR
    B1["Booking 1: DAC(0) -> CGP(2)\nlegIndexes: [0, 1]"] -->|"Inserts (T1, S1, 0) & (T1, S1, 1)"| IDX["Partial Unique Index\n(tripId, seatId, legIndexes)\nwhere status in [held, active]"]
    B2["Booking 2: BBJ(1) -> CGP(2)\nlegIndexes: [1]"] -->|"Collision on (T1, S1, 1) -> E11000"| ABORT["TX Aborts -> HTTP 409 Conflict"]
    B3["Booking 3 (if B1 was 0->1): BBJ(1) -> CGP(2)\nlegIndexes: [1]"] -->|"No overlap on [0] vs [1] -> Allowed"| OK["Both Bookings Commit Safely"]
```

Representative `seat_allocations` document:

```json
{
  "_id": "019b12b0-0010-7000-8000-000000000501",
  "operatorId": "019b1200-0001-7000-8000-000000000001",
  "tripId": "019b12a0-4e80-7c10-9a11-3d9c8e1a0001",
  "seatId": "019b1230-0004-7000-8000-000000000099",
  "bookingId": "019b12c0-0020-7000-8000-000000000701",
  "fromStopSequence": 0,
  "toStopSequence": 1,
  "legIndexes": [0],
  "status": "active",
  "expiresAtUtc": null,
  "allocatedAtUtc": "2026-12-11T17:15:00.000Z",
  "releasedAtUtc": null
}
```

---

### 4.3 Temporary reservations & expiration (`TODO(Q-011)`)

**Critical decision — Explicit transactional expiry instead of MongoDB TTL deletion:**
Never place a MongoDB TTL index on `bookings` or `seat_allocations` to expire holds:
1. TTL indexes hard-delete documents asynchronously (~60-second background pass), violating auditability and retention (`data-and-consistency.md` §13).
2. Deleting a `seat_allocation` via TTL without updating `bookings` and `audit_events` creates split-brain state.

If temporary holds are approved under `Q-011`:
- Creation inserts `bookings` (`status: "held"`, `expiresAtUtc`) and `seat_allocations` (`status: "held"`, `expiresAtUtc`). Because `"held"` is included in the partial unique index filter, held seats block concurrent bookings during the hold window.
- A scheduled expiry worker queries `{ status: "held", expiresAtUtc: { $lte: nowUtc } }` in bounded batches and runs a per-booking transaction (`bookings.status` `"held" → "expired"`, `seat_allocations.status` `"held" → "expired"`, `audit_events` append).
- Confirming a held booking filters `{ _id: bookingId, status: "held", expiresAtUtc: { $gt: nowUtc } }`, preventing confirmation after expiry.

---

### 4.4 Concurrent booking prevention & idempotency

Every `POST /api/v1/bookings` and `POST /api/v1/bookings/{id}/cancel` enforces:
1. **Idempotency gate (`idempotency_keys`):** Unique index on `{ actorId: 1, operation: 1, key: 1 }` prevents duplicate execution across retries and concurrent double-clicks.
2. **Single ACID transaction:** `bookings` + `booking_passengers` + `seat_allocations` + `audit_events` + `notification_outbox` + `idempotency_keys` commit together. Any `E11000` on `seat_allocations` aborts the entire transaction (`409 Conflict`).

Representative `idempotency_keys` document:

```json
{
  "_id": "019b12d0-0030-7000-8000-000000000901",
  "actorId": "019b1000-0001-7000-8000-000000000042",
  "operation": "create_booking",
  "key": "6d9b3b5c-7d9a-4f3b-8e2a-91d4f6a12345",
  "requestHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "status": "completed",
  "responseStatus": 201,
  "responseBody": {
    "bookingId": "019b12c0-0020-7000-8000-000000000701",
    "reference": "TODO_Q006_REF"
  },
  "createdAtUtc": "2026-12-11T17:15:00.000Z",
  "expiresAtUtc": null
}
```

---

### 4.5 Booking & payment consistency (v1 no-payment model)

Per [ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md) and `AGENTS.md` §10:
- **No payment collections or card fields exist in v1.**
- **Financial/snapshot consistency:** `bookings.totalPoisha` (integer `BDT` minor units) equals the exact sum of `booking_passengers[].farePoisha` (`INV-005`, once `Q-004` is defined) and is frozen alongside trip/station/seat labels in `snapshot` inside the booking transaction.
- **Future v2 extension point:** When online payments are introduced in a future version via an ADR, a separate `payments` module/collection will reference `bookingId` and drive a `PendingPayment → Confirmed` transition without altering historical v1 snapshots.

Representative `bookings` and `booking_passengers` documents:

```json
{
  "_id": "019b12c0-0020-7000-8000-000000000701",
  "reference": "TODO_Q006_REF",
  "operatorId": "019b1200-0001-7000-8000-000000000001",
  "userId": "019b1000-0001-7000-8000-000000000042",
  "tripId": "019b12a0-4e80-7c10-9a11-3d9c8e1a0001",
  "fromStopSequence": 0,
  "toStopSequence": 1,
  "status": "confirmed",
  "totalPoisha": 55000,
  "currency": "BDT",
  "expiresAtUtc": null,
  "confirmedAtUtc": "2026-12-11T17:15:00.000Z",
  "cancelledAtUtc": null,
  "cancellationReason": null,
  "snapshot": {
    "trainCode": "701",
    "trainName": "Suborno Express",
    "originStationCode": "DAC",
    "destinationStationCode": "BBJ",
    "serviceDateDhaka": "2026-12-20",
    "departureAtUtc": "2026-12-20T01:00:00.000Z"
  },
  "idempotencyKeyId": "019b12d0-0030-7000-8000-000000000901",
  "version": 1,
  "schemaVersion": 1,
  "createdAtUtc": "2026-12-11T17:15:00.000Z",
  "updatedAtUtc": "2026-12-11T17:15:00.000Z"
}
```

```json
{
  "_id": "019b12c5-0021-7000-8000-000000000702",
  "operatorId": "019b1200-0001-7000-8000-000000000001",
  "bookingId": "019b12c0-0020-7000-8000-000000000701",
  "seatId": "019b1230-0004-7000-8000-000000000099",
  "seatLabelSnapshot": "KA-12",
  "coachCodeSnapshot": "KA",
  "farePoisha": 55000,
  "fullName": "Rahim Uddin",
  "identityFields": {},
  "status": "active"
}
```

---

## 5. Complete Index Catalog & Query Patterns

| Collection | Index specification | Options / Partial filter | Primary query pattern supported |
|---|---|---|---|
| **`users`** | `{ email: 1 }` | `unique: true` | Login & duplicate registration check |
| **`sessions`** | `{ token: 1 }`; `{ userId: 1, expiresAt: 1 }` | `unique` on `token` | Better Auth session lookup & revocation |
| **`accounts`** | `{ userId: 1, providerId: 1 }`; `{ providerId: 1, accountId: 1 }` | — | Better Auth credential/account lookup |
| **`verifications`** | `{ identifier: 1, expiresAt: 1 }` | — | Email verification & password reset (`Q-018`) |
| **`two_factors`** | `{ userId: 1 }` | `unique: true` | Privileged account TOTP MFA (`Q-018`) |
| **`operators`** | `{ code: 1 }` | `unique: true` | Operator lookup by slug/code |
| **`operator_memberships`** | `{ operatorId: 1, userId: 1 }`; `{ userId: 1 }` | `unique` on `(operatorId, userId)` | Staff scope resolution at auth |
| **`passenger_profiles`** | `{ userId: 1 }` | `unique: true` | Self-service profile fetch/update |
| **`stations`** | `{ operatorId: 1, code: 1 }`; `{ operatorId: 1, status: 1 }` | `unique` on `(operatorId, code)` | Catalog management & public station list |
| **`routes`** | `{ operatorId: 1, code: 1 }` | `unique` on `(operatorId, code)` | Staff route management |
| **`route_stops`** | `{ routeId: 1, sequence: 1 }`; `{ routeId: 1, stationId: 1 }` | `unique` on `(routeId, sequence)` | Ordered stop lookup |
| **`trains`** | `{ operatorId: 1, code: 1 }` | `unique` on `(operatorId, code)` | Fleet management |
| **`coaches`** | `{ trainId: 1, code: 1 }`; `{ trainId: 1, sequence: 1 }` | `unique` on `(trainId, code)` | Train layout rendering |
| **`seats`** | `{ coachId: 1, seatNumber: 1 }`; `{ trainId: 1, status: 1 }` | `unique` on `(coachId, seatNumber)` | Trip seat map & 100-seat validation |
| **`fares`** | `{ operatorId: 1, routeId: 1, status: 1, effectiveFromUtc: -1 }` | — | Fare lookup (`TODO(Q-004)`) |
| **`service_calendars`** | `{ operatorId: 1, routeId: 1, status: 1 }` | — | Schedule generation (`TODO(Q-005)`) |
| **`trips`** | `{ status: 1, serviceDateDhaka: 1, stopStationIds: 1 }`; `{ operatorId: 1, serviceDateDhaka: 1, routeId: 1 }`; `{ routeId: 1, departureAtUtc: 1 }` | Multikey on `stopStationIds` | Multi-station passenger search + staff schedule list |
| **`seat_allocations`** | `{ tripId: 1, seatId: 1, legIndexes: 1 }`; `{ bookingId: 1 }`; `{ tripId: 1, status: 1 }`; `{ status: 1, expiresAtUtc: 1 }` | **`unique: true`**, multikey on `legIndexes`, `partialFilterExpression: { status: { $in: ["held", "active"] } }` | **Atomic double-booking prevention**; seat-map availability; hold expiry sweep |
| **`bookings`** | `{ reference: 1 }`; `{ userId: 1, createdAtUtc: -1 }`; `{ operatorId: 1, tripId: 1, status: 1 }` | `unique: true` on `reference` | PNR lookup, passenger history, operator booking list |
| **`booking_passengers`** | `{ bookingId: 1 }` | — | Ticket & passenger list retrieval |
| **`notification_outbox`** | `{ status: 1, nextAttemptAtUtc: 1 }`; `{ eventId: 1 }`; `{ bookingId: 1 }` | `unique` on `eventId` | Atomic worker claim (`findOneAndUpdate`) & tracing |
| **`notification_templates`** | `{ templateKey: 1, channel: 1, locale: 1, version: -1 }` | `unique` composite | Template resolution (`TODO(Q-008)`) |
| **`audit_events`** | `{ entityType: 1, entityId: 1, occurredAtUtc: -1 }`; `{ actorId: 1, occurredAtUtc: -1 }`; `{ operatorId: 1, occurredAtUtc: -1 }` | — | Admin audit investigations |
| **`idempotency_keys`** | `{ actorId: 1, operation: 1, key: 1 }` | `unique: true`; TTL only if approved (`Q-013`) | Safe retry replay & conflict rejection |

---

## 6. Validation Rules, Migrations & Retention

- **MongoDB `$jsonSchema` enforcement:** Applied to `bookings`, `seat_allocations`, `audit_events`, `idempotency_keys`, and `users` to enforce `bsonType: "string"` UUIDv7 `_id`, integer `poisha` (`bsonType: ["int", "long"]`, `minimum: 0`), valid `status` enums, and `currency === "BDT"`.
- **Query safety (`AGENTS.md` §9):** Never build MongoDB filters from raw user objects; strip unknown Zod fields; reject keys starting with `$` or containing `.`; never allow user-supplied regex; enforce `maxTimeMS` and pagination limits.
- **Migration order (`data-and-consistency.md` §16):** (1) Apply backward-compatible indexes → (2) deploy dual-read/write code → (3) bounded backfill → (4) tighten `$jsonSchema` → (5) clean obsolete fields after rollback window.
- **Retention (`TODO(Q-013)`):** Do not configure TTL auto-deletion on `bookings`, `seat_allocations`, `audit_events`, `notification_outbox`, or `idempotency_keys` until legal/product retention rules are approved.

---

## 7. Critical Decisions & Open Database Questions

| Decision | Rationale | Dependent open questions |
|---|---|---|
| **Multikey `legIndexes` partial unique index** | Enforces non-overlapping seat allocation across both whole-trip and multi-station segment bookings atomically in MongoDB without external locks. | `Q-005` (whole-trip vs segment booking) |
| **Embedded `stops` + `stopStationIds` on `trips`** | Enables single-query indexed multi-station search without expensive `$lookup` joins on `route_stops` in serverless paths. | `Q-005` (stop/schedule model) |
| **Explicit expiry sweep over TTL deletion** | Preserves booking/allocation auditability and prevents split-brain state if temporary holds are enabled. | `Q-011` (hold existence & duration) |
| **Zero speculative payment fields** | Complies strictly with `ADR-0001` and `AGENTS.md` §10 while isolating `totalPoisha` snapshots for future v2 payment module linking. | `Q-004` (fare rules), `Q-014` (receipts) |
| **Unbounded retention until `Q-013`** | Avoids accidental loss of audit or idempotency records before Bangladesh legal/privacy policies are confirmed. | `Q-013` (retention & deletion policy) |
