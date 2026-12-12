# ADR-0011: Money, time, and identifier conventions

> **Status:** Accepted · **Date:** 2026-12-11 (accepted 2026-12-12) · **Owner:** Architecture

## Context
Financial rounding bugs, timezone ambiguity around overnight/local schedules, and leaked sequential database IDs are common failure modes in booking systems ([data-and-consistency.md](../architecture/data-and-consistency.md#11-money-time-and-identifiers)).

## Decision
1. **Money:** Represent all monetary amounts as integer **poisha** (1 BDT = 100 poisha) paired with an explicit currency code (`BDT`). Never use floating-point numbers or arithmetic for money; format for display using `Intl.NumberFormat` at the presentation boundary.
2. **Time:** Store all timestamps/instants in **UTC** (`ISO 8601`). Convert to **Asia/Dhaka** (UTC+6, no DST) only at UI presentation or when interpreting schedule-local definitions with explicit timezone context. Never parse ambiguous date strings.
3. **Identifiers:**
   - Generate **UUIDv7** strings in the application layer for domain IDs stored as MongoDB `_id` (time-ordered for index locality without exposing sequential counts).
   - Never expose internal `_id` values as public booking references. Generate a separate, unique, human-readable **booking reference** not derived from sequential IDs or timestamps alone (`Q-006`).

## Alternatives considered
- **MongoDB `ObjectId` as public/domain IDs:** Couples domain entities to MongoDB types (`domain/` must stay Mongoose-free) and leaks creation-order metadata.
- **Decimal128 / floats for BDT:** Adds unnecessary complexity or precision drift compared to integer minor units.

## Consequences
- All domain entities carry pure string UUIDv7 IDs independent of persistence.
- Fare rounding rules remain isolated in a domain service once `Q-004` is defined.

## Open dependencies / follow-ups
- `Q-004` (fare calculation, discounts, taxes, rounding), `Q-005` (schedule local-time/calendar semantics), `Q-006` (public booking reference format).
