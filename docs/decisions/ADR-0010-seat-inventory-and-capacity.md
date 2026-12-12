# ADR-0010: Seat inventory model and 100-seat v1 constraint

> **Status:** Accepted · **Date:** 2026-12-11 (accepted 2026-12-12) · **Owner:** Architecture / Product

## Context
V1 specifies **100 seats per train** (`FR-005`, `NFR-012`), while the exact coach/seat/berth layout (`Q-002`) and whether capacity applies per physical train, schedule, or departure (`Q-003`) remain open. Seat availability shown during search/selection can become stale before submission.

## Decision
1. **Capacity as data:** Never hardcode `100` in domain or application logic. Model trains, coaches, seats, and trip capacity as data validated against the configured capacity rule.
2. **Advisory search vs authoritative booking:** Search and seat-map endpoints return **advisory** availability. Booking creation atomically rechecks seat validity and reserves seats via `seat_allocations` inside the booking transaction.
3. **Allocation lifecycle:** `seat_allocations` links `(tripId, seatId, bookingId)` with an explicit status (`active` vs released/cancelled). A partial unique index on `{ tripId: 1, seatId: 1 }` for active allocations guarantees no double booking (`NFR-017`).

## Alternatives considered
- **Embedded seat-bitmask/array on `trips`:** Less flexible for per-seat passenger assignment, historical allocation auditability, and future hold/partial-cancellation extensions.
- **Hardcoded 100-seat constant:** Rejected because capacity and coach layouts vary over time and across operators.

## Consequences
- Seat-allocation correctness is independent of how coaches or classes are eventually structured.
- Full seat-map rendering and catalog validation cannot be finalized until `Q-002` and `Q-003` are answered.

## Open dependencies / follow-ups
- `Q-002` (coach/seat/berth layout, numbering, classes), `Q-003` (100-seat scope: physical train vs schedule vs departure), `Q-011` (booking holds/expiry).
