# ADR-0004: MongoDB Atlas and transactional consistency

> **Status:** Accepted · **Date:** 2026-12-11 (updated 2026-12-12) · **Owner:** Architecture

## Context
Preventing double booking under concurrent requests is the system's highest-priority correctness requirement (`NFR-017`). Search availability is advisory and race conditions between read and write must not allow two bookings to reserve the same seat on the same trip.

## Decision
Use **MongoDB Atlas (replica set)** with multi-document ACID transactions and database-enforced uniqueness ([data-and-consistency.md](../architecture/data-and-consistency.md)):

1. **Atomic transaction boundaries:**
   - **Booking creation** commits `bookings`, `booking_passengers`, active `seat_allocations`, `audit_events`, `notification_outbox`, and `idempotency_keys` in one transaction.
   - **Booking cancellation** commits booking status change, release of active `seat_allocations`, `audit_events`, `notification_outbox`, and `idempotency_keys` in one transaction.
2. **Database invariant:** Enforce non-overlapping active/held allocations via a **multikey partial unique index** on `seat_allocations`: `{ tripId: 1, seatId: 1, legIndexes: 1 }` filtered to `{ status: { $in: ["held", "active"] } }`. Whole-trip bookings use `legIndexes: [0]`; segment-based bookings (if approved under `Q-005`) expand `legIndexes: [from..to-1]` without a schema rewrite.
3. **Conflict & retry handling:** Map duplicate-key errors to HTTP `409 Conflict` (never `500`), apply bounded retries only for `TransientTransactionError` / `UnknownTransactionCommitResult`, and forbid external I/O inside transactions.
4. **Replica set everywhere:** Local development and CI integration/concurrency tests must run against a real MongoDB replica set, never mocks.
5. **Explicit index management:** Disable `autoIndex` in production; manage indexes and schema evolution via versioned scripts.

## Alternatives considered
- **Application-level locks / in-memory mutexes:** Rejected because Vercel serverless instances are stateless and horizontally scaled.
- **Optimistic check-then-insert without partial unique index:** Rejected because concurrent inserts without a unique constraint can still double-allocate.

## Consequences
- Strong double-booking prevention enforced by MongoDB itself even if application checks race.
- Transactions must remain short and local; external notification providers cannot be called inline.
- Local and CI environments require a MongoDB replica set setup.

## Open dependencies / follow-ups
- `Q-011` (booking hold/expiry states affecting active allocation filter), `Q-013` (retention/TTL rules).
- Phase 1/2: replica-set Docker setup and concurrency test harness.
