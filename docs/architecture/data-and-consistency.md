# Data and Consistency

> **Status:** Proposed · **Owner:** Architecture · **Last updated:** 2026-12-12

This document defines how MongoDB is used safely: transaction boundaries, indexes, idempotency, schema evolution, and the rules that protect booking integrity. It is binding for implementation unless superseded by an ADR.

Related decisions:

- [ADR-0004: MongoDB Atlas and transactional consistency](../decisions/ADR-0004-mongodb-and-transactions.md)
- [ADR-0010: Seat inventory and 100-seat constraint](../decisions/ADR-0010-seat-inventory-and-capacity.md)
- [ADR-0011: Money, time, and identifiers](../decisions/ADR-0011-money-time-identifiers.md)

---

## 1. Principles

1. **MongoDB Atlas is the system of record.** No other store is authoritative in v1.
2. **The database enforces what it can.** Unique indexes protect invariants even when application code has a bug.
3. **Transactions are short and local.** No external I/O inside a transaction.
4. **Availability is advisory.** The booking transaction rechecks and allocates.
5. **One module owns each collection.** No direct cross-module access.
6. **Every query is bounded and indexed.** No unbounded scans or aggregations in request paths.
7. **Schema changes are versioned and reversible.** No automatic index sync in production.
8. **History is preserved.** Bookings snapshot relevant details; referenced catalog records are archived.
9. **PII is minimized and never logged.**
10. **Uncertain business rules stay unresolved.** They are not encoded as defaults.

---

## 2. Atlas topology and environments

| Environment | Database | Notes |
|---|---|---|
| Local | MongoDB replica set (for example, a local Docker replica set) | Transactions require a replica set; a standalone `mongod` is insufficient. |
| Preview | Dedicated Atlas database or cluster | Synthetic data only; never production PII. |
| Production | Atlas production cluster | Least-privilege database user; backups enabled; monitoring enabled. |

Rules:

- One logical database per environment.
- Do not use cross-database transactions.
- Use TLS and a least-privilege application user. The application must not use an Atlas admin user.
- Network access must be restricted as tightly as the Vercel deployment model allows. The trade-off is documented as a risk in ADR-0009.
- Connection strings and credentials are secrets; they are never committed.

---

## 3. Planned collections

Collection names are a design target. Changes that alter ownership or boundaries require review.

| Collection | Owner module | Purpose |
|---|---|---|
| `users` | identity | User identity, role, status, Better Auth user record. |
| `sessions` | identity | Better Auth active sessions, expiration, revocation state. |
| `accounts` | identity | Better Auth credential/account records (Argon2id password hash). |
| `verifications` | identity | Better Auth verification and password-reset tokens (`Q-018`). |
| `jwks` | identity | Better Auth JWT signing keys (JWKS) for the JWT plugin. |
| `operators` | operators | Operator records. |
| `operator_memberships` | operators | User-to-operator staff membership. |
| `passenger_profiles` | passengers | Account-holder profile data. |
| `stations` | catalog | Stations. |
| `routes` | catalog | Routes. |
| `route_stops` | catalog | Ordered stops within a route. |
| `trains` | catalog | Trains. |
| `coaches` | catalog | Coaches within a train. |
| `seats` | catalog | Seats/berths within a coach. |
| `fares` | catalog | Fare definitions (model TBD, Q-004). |
| `trips` | scheduling | Scheduled departures. |
| `service_calendars` | scheduling | Calendar/recurrence data (model TBD, Q-005). |
| `seat_allocations` | inventory | Active and historical seat reservations. |
| `bookings` | bookings | Booking aggregate. |
| `booking_passengers` | bookings | Travelers named on a booking. |
| `notification_outbox` | notifications | Pending/sent notification records. |
| `notification_templates` | notifications | Template definitions, if stored in the database (TBD, Q-008). |
| `audit_events` | audit | Immutable audit history. |
| `idempotency_keys` | platform/application | Idempotency records for repeat-safe requests. |

Derived reporting read models may be added later, owned by the reporting module.

---

## 4. Transaction boundaries

### 4.1 Booking creation

The following must commit atomically in **one transaction**:

1. Booking document.
2. Booking passenger documents.
3. Active seat allocation documents.
4. Audit event(s).
5. Notification outbox record(s).
6. Idempotency completion record (or an equivalent atomic marker).

If any step fails, the whole transaction rolls back.

### 4.2 Booking cancellation

The following must commit atomically:

1. Booking status change to cancelled.
2. Release of all active seat allocations for the booking.
3. Audit event(s).
4. Notification outbox record(s).
5. Idempotency completion record.

### 4.3 Rules

- Do not call an email/SMS provider, payment provider, or any other external service inside a transaction.
- Keep transactions short. Avoid large reads; load only the documents needed for the invariant checks.
- Use the MongoDB session consistently for every read and write in the transaction.
- Handle `TransientTransactionError` and `UnknownTransactionCommitResult` with bounded retries.
- Do not transactionally span databases.
- Do not use transactions for simple single-document updates that do not need them.

---

## 5. Preventing double booking

### 5.1 Database constraint

Create a **multikey partial unique index** on `seat_allocations`:

- Key: `{ tripId: 1, seatId: 1, legIndexes: 1 }`
- Unique: `true`
- Partial filter: `{ status: { $in: ["held", "active"] } }`

Whole-trip bookings use `legIndexes: [0]`; segment-based bookings (if approved under `Q-005`) expand `legIndexes: [fromStopSequence .. toStopSequence - 1]`. This guarantees that even if two requests pass the application-level availability check, no overlapping allocation can exist for a trip/seat/leg.

### 5.2 Transactional recheck

Inside the booking transaction:

1. Re-read the trip and relevant seat records.
2. Verify the seats belong to the trip and are bookable.
3. Attempt to insert active allocations.
4. If a duplicate-key error occurs, abort the transaction and return a conflict.
5. Do not rely solely on an earlier availability query.

### 5.3 Error mapping

| Condition | Result |
|---|---|
| Seat already allocated | `409 Conflict` with a stable error code; the user must reselect. |
| Trip not bookable / not found | `404` or `422` as appropriate. |
| Transient transaction failure after retries | `503` with a retry hint; log with correlation ID. |
| Duplicate idempotent request | Replay the original outcome, do not create a second booking. |

### 5.4 Concurrency tests

Tests must simulate concurrent booking attempts for the same trip/seat and prove that exactly one succeeds. Tests must run against a real MongoDB replica set, not a mock.

---

## 6. Idempotency

Booking creation and cancellation must accept an `Idempotency-Key` header.

Requirements:

- Scope keys by actor and operation; do not allow one actor to replay another actor's key.
- Store a hash of the request payload. If the same key is reused with a different payload, return `409`/`422`.
- Store the completed response status and body (or a safe reference) for replay.
- Make the idempotency record and the business change commit atomically where possible.
- Apply a retention/TTL policy only after approval; do not invent a duration (Q-013).
- Use a unique index to prevent concurrent duplicate inserts.
- Do not cache sensitive data longer than necessary.

Idempotency is a correctness feature, not an optimization.

---

## 7. Outbox and asynchronous delivery

The outbox pattern protects the booking transaction from notification failures.

### 7.1 Write path

- The booking/cancellation transaction inserts an outbox record with a stable event ID, type, payload reference, status, attempt count, and next-attempt time.
- The payload must contain only what the worker needs; avoid unnecessary PII.
- The outbox record is committed with the business change.

### 7.2 Delivery path

- A worker claims pending records atomically (for example with `findOneAndUpdate`).
- It sends through the approved provider adapter (TBD, Q-008).
- It records success or failure and schedules a retry with backoff.
- It is safe to process the same record more than once; delivery must be idempotent where the provider supports it.
- Poison records are moved to a failed state and alerted after a bounded number of attempts.

### 7.3 Scheduler

Vercel Cron or a dedicated worker triggers delivery. The choice and limits are recorded in ADR-0009 and the operations documentation. A cron endpoint must be authenticated and safe to invoke repeatedly.

---

## 8. Schema validation and evolution

- Define Mongoose schemas with strict mode; do not use `strict: false` for domain data.
- Add MongoDB JSON Schema validators for critical collections where practical.
- Validate API input with Zod schemas in `server/` (aligned with the OpenAPI contract) before it reaches the domain.
- Validate domain invariants in the domain layer, not only in the database.
- Use versioned, reviewable migration scripts for shape changes.
- Do not rely on Mongoose `autoIndex` in production; create indexes through explicit, idempotent scripts.
- Use backward-compatible changes: add optional fields, backfill, then enforce.
- Destructive changes require a backup, a rollback plan, and approval.
- Consider a `schemaVersion` field for documents that evolve independently.

---

## 9. Indexing standards

### 9.1 Planned indexes

| Collection | Index | Purpose |
|---|---|---|
| `users` | unique `email` (normalized) | Login and uniqueness. |
| `operators` | unique `slug` or approved natural key | Operator identity. |
| `operator_memberships` | unique `(operatorId, userId)`; `userId` | Staff lookup and scope. |
| `stations` | unique `(operatorId, code)` | Operator-scoped station codes. |
| `routes` | unique `(operatorId, code)` | Operator-scoped route codes. |
| `trains` | unique `(operatorId, code)` | Operator-scoped train codes. |
| `trips` | `(operatorId, serviceDate, routeId)`; `(routeId, departureAtUtc)` | Search and staff queries. |
| `bookings` | unique `reference`; `(userId, createdAt)`; `(tripId, status)` | Lookup, history, reporting. |
| `booking_passengers` | `(bookingId)`; `(bookingId, seatId)` if assigned | Booking retrieval. |
| `seat_allocations` | unique partial `(tripId, seatId)` where active; `(bookingId)`; `(tripId, status)` | Double-booking prevention and queries. |
| `idempotency_keys` | unique `(actorId, operation, key)`; TTL if approved | Repeat-safe requests. |
| `notification_outbox` | `(status, nextAttemptAt)`; `(bookingId)` | Worker claiming and tracing. |
| `audit_events` | `(entityType, entityId, occurredAt)`; `(actorId, occurredAt)` | Investigation and audit queries. |

Indexes are a starting point. Every new query pattern requires an index review and, where relevant, an `explain` plan.

### 9.2 Rules

- No collection scans on user-facing paths.
- No unbounded `find` without pagination or a hard limit.
- Use projections to avoid loading unnecessary PII.
- Use `maxTimeMS` for reporting and administrative queries.
- Avoid regular expressions without anchors and index support; never allow user-supplied regex.
- Review index write cost; do not add indexes speculatively.

---

## 10. Referential integrity and snapshots

MongoDB does not enforce foreign keys. The application must:

- Validate referenced entities before writing.
- Use stable IDs; never reuse IDs.
- Archive referenced catalog records instead of hard-deleting them.
- Snapshot trip, route, fare, and passenger details on the booking at confirmation time.
- Avoid cascading deletes. Define explicit archival and retention behavior.
- Use transactions for multi-document changes that must be atomic.
- Treat orphan detection and repair as a maintenance task, not a normal request path.

Snapshots are essential because catalog data may change after a booking. A past booking must remain interpretable without joining to mutable catalog records.

---

## 11. Money, time, and identifiers

### Money

- Store integer **poisha** and an explicit currency code (`BDT`).
- Never store money as a float or double.
- Keep rounding rules in one domain service once Q-004 is answered.
- Format for display with `Intl.NumberFormat` and an approved locale.

### Time

- Store instants in UTC.
- Convert to `Asia/Dhaka` at presentation and when interpreting schedule-local times.
- Store the timezone context for date-only or local-time fields.
- Do not parse ambiguous date strings; use explicit ISO 8601 formats.
- Ensure cron and reporting windows use UTC unless a documented schedule rule says otherwise.

### Identifiers

- Use application-generated **UUIDv7** strings stored as `_id`.
- Do not expose raw `_id` values as public references.
- Generate booking references separately, with a unique index and a non-sequential format (Q-006).
- Do not derive a booking reference from a database sequence or timestamp alone.

See [ADR-0011](../decisions/ADR-0011-money-time-identifiers.md).

---

## 12. Reporting reads

- Reporting must not compete with the booking path for resources.
- Use bounded queries, projections, and pagination.
- Prefer precomputed read models for heavy aggregates.
- Secondary reads may be acceptable for reports if slight staleness is acceptable; document the read preference.
- Never run unbounded aggregations in a user request.
- Reporting is read-only; it must not mutate domain collections.
- Definitions of KPIs and retention are TBD (Q-010, Q-013).

---

## 13. Backups, restore, and retention

- Enable Atlas backups and point-in-time recovery according to the approved plan.
- Test restore procedures before launch; a backup that has never been restored is not proven.
- Define RPO/RTO with the business; they are currently TBD.
- Retention for bookings, audit events, idempotency keys, outbox records, and PII is TBD (Q-013).
- TTL indexes are allowed only for approved retention policies.
- Do not use production data in lower environments.

---

## 14. Failure handling

| Failure | Behavior |
|---|---|
| Duplicate active allocation | Abort transaction; return `409`; do not retry blindly. |
| Transient transaction error | Retry the transaction with bounded backoff. |
| Unknown commit result | Re-read by idempotency key/booking reference before retrying. |
| Atlas failover / network error | Return a retryable error; log correlation ID; do not double-charge or double-book. |
| Notification provider failure | Keep the booking confirmed; retry the outbox record. |
| Cron invocation missed | Next run picks up pending records; alert on backlog. |
| Malformed legacy document | Fail closed for writes; quarantine and repair with an approved script. |

---

## 15. Data-access rules

- Controllers and UI code never query MongoDB directly.
- Each module accesses its own collections through repositories/adapters.
- Cross-module reads use the owning module's application interface.
- Every staff query includes the operator scope; never trust a client-supplied `operatorId`.
- Never pass a raw request body to a query or update.
- Reject unexpected keys beginning with `$` and reject dots in keys where not explicitly allowed.
- Use allowlists for sortable/filterable fields.
- Log query errors without logging query values that may contain PII.

---

## 16. Change and deployment order

For a schema/index change:

1. Review the query patterns and proposed indexes.
2. Apply backward-compatible indexes first.
3. Deploy code that tolerates both old and new shapes.
4. Backfill data if required, in bounded batches.
5. Enforce the new shape/validation.
6. Remove obsolete fields/indexes only after a verified rollback window.

Never deploy a destructive migration and code that depends on it in the same irreversible step.

---

## 17. Verification checklist

- [ ] Booking creation and cancellation have explicit transaction boundaries.
- [ ] Active allocation uniqueness is enforced by a partial unique index.
- [ ] Concurrency tests run against a real replica set.
- [ ] Idempotency is tested for duplicate and conflicting payloads.
- [ ] Every query path has an index and a bounded result set.
- [ ] No external call occurs inside a transaction.
- [ ] Booking snapshots preserve historical meaning.
- [ ] PII is minimized and excluded from logs.
- [ ] Backups and restore steps are documented and tested.
- [ ] Retention decisions are approved, not assumed.
