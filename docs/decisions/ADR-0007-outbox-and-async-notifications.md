# ADR-0007: Transactional outbox for asynchronous notifications

> **Status:** Accepted · **Date:** 2026-12-11 (accepted 2026-12-12) · **Owner:** Architecture

## Context
Bookings and cancellations trigger transactional notifications (`FR-008`), but external email/SMS providers can be slow or temporarily unavailable. Calling an external provider inside a MongoDB transaction violates transaction rules and risks rolling back or timing out valid bookings.

## Decision
Use the **transactional outbox pattern** ([data-and-consistency.md](../architecture/data-and-consistency.md#7-outbox-and-asynchronous-delivery)):

1. **Atomic enqueue:** Insert `notification_outbox` records (event ID, type, minimal payload reference, status, attempt count, `nextAttemptAt`) inside the same MongoDB transaction as the booking or cancellation.
2. **Asynchronous delivery:** A background worker claims pending records atomically (e.g., `findOneAndUpdate`), dispatches via the notification adapter, and records success or schedules bounded retries with backoff.
3. **Isolation & idempotency:** Delivery failures never roll back a confirmed booking. Delivery must be idempotent, and poison records transition to a failed/alerted state after bounded attempts.
4. **No premature SDKs:** Do not integrate a specific email/SMS provider SDK until `Q-008` is resolved.

## Alternatives considered
- **Synchronous provider call after commit without outbox:** Risks lost notifications if the serverless function terminates or fails between DB commit and provider call.
- **External message broker (Kafka/SQS) in v1:** Rejected to avoid extra infrastructure until measured throughput requires it.

## Consequences
- Booking latency is decoupled from external notification provider latency.
- Requires a scheduled trigger (Vercel Cron or dedicated worker; choice finalized when implemented per [AGENTS.md](../../AGENTS.md#56-serverless-deployment-constraints)) and outbox backlog monitoring.

## Open dependencies / follow-ups
- `Q-008` (notification channels, provider, templates, triggers, retry policy), `Q-013` (outbox retention).
