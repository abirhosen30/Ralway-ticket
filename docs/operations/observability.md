# Observability, Logging, Health Checks & Alerting

> **Status:** Accepted · **Owner:** Operations · **Last updated:** 2026-12-12

Related documents: [NFRs](../architecture/non-functional-requirements.md) · [Environments & Deployment](environments-and-deployment.md) · [07-security-testing.md](../07-security-testing.md)

---

## 1. Structured JSON Logging

- **No `console.log` in application code.** `server/` emits structured JSON logs to `stdout`.
- Required fields: `timestampUtc`, `level`, `service` (`railway-server`), `environment`, `correlationId` (`X-Correlation-Id` propagated or generated UUIDv7), `method`, `path`, `statusCode`, `durationMs`, and `message`.
- **Mandatory redaction:** Never log `password`, `authorization`, `cookie`, `set-cookie`, `token`, `secret`, `BETTER_AUTH_SECRET`, `MONGODB_URI`, or passenger PII (`email`, `phone`, `fullName`, `identityFields`).

## 2. Health Checks

| Endpoint | Purpose | Success | Failure |
|---|---|---|---|
| `GET /api/v1/health/live` | Process liveness (no external I/O) | `200` `{ status: "ok", timestampUtc }` | Non-200 / timeout |
| `GET /api/v1/health/ready` | MongoDB Atlas replica-set ping | `200` `{ status: "ready", checks: { mongodb: "up" } }` | `503` `{ status: "degraded", checks: { mongodb: "down" } }` |

## 3. Metrics & Alerting Targets (Pre-Launch)

- **HTTP & latency:** Track request rate, `4xx`/`5xx` rates, and p95 latency against `NFR-006`–`NFR-011`.
- **Booking integrity & outbox:** Alert on elevated `409` conflict spikes, `503` transient transaction exhaustion, `notification_outbox` backlog/poison items, and readiness probe failures.
- **Audit visibility:** Immutable `audit_events` are queried via `GET /api/v1/admin/audit-events` (`admin` only, `maxTimeMS`-bounded).
