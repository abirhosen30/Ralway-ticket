# Production Release Readiness & Operational Runbook (`T-504`)

> **Status:** Pre-Launch Audit (in progress) · **Last updated:** 2026-12-14 · **Related:** [AGENTS.md](../AGENTS.md) · [07-security-testing.md](07-security-testing.md) · [08-development-roadmap.md](08-development-roadmap.md) · [Environments & Deployment](operations/environments-and-deployment.md) · [Observability](operations/observability.md)

## Progress update (2026-12-14)

- **Phase 0:** 100% complete (docs/ADRs finalized; `Q-001..Q-019` inventoried/deferred).
- **Phase 1 (active):** ~95% complete. Baseline rate limiting wired (Mongo atomic counter; `/api/auth` middleware + booking create/cancel + trip search/seat-map guards) with unit/HTTP 429 tests. CI now includes gitleaks secret scan, non-blocking dependency-audit visibility, and an ephemeral real MongoDB replica-set integration job (`npm run test:integration`); local `server/docker-compose.mongo.yml` harness added. Safe `server/` audit fixes applied.
- **Phase 2:** ~75% partial (catalog/scheduling/operators/staff UI present; business-rule-gated items remain).
- **Phase 3:** ~75% partial (search/seat-map/booking/cancel flows present; real-Mongo integration harness proves a single-seat allocation winner under two concurrent `BookingsService.createBooking` calls, partial-unique-index E11000 behavior, and idempotent replay returning the same booking with no extra allocation; real run evidence still needs to be captured from CI/local replica set).
- **Phase 4:** ~60% partial (outbox/cron dispatch/reports/admin/audit present; provider/KPI/hold/permission decisions gated by `Q-xxx`).
- **Phase 5:** ~38% started (security baseline + runbook; local `npm run verify` preflight added to both projects; Playwright + axe E2E scaffold and CI gate added for keyboard search + WCAG 2.1 AA public pages; launch gates pending).
- **Verification this session:** `npm run verify` passing in both `server/` (37 passed, 2 integration skipped) and `client/` (8 passed, production build OK); integration harness skips safely when no replica-set URI is configured; new E2E specs typecheck and lint clean. Not yet run locally: Playwright+axe E2E (Chromium install in progress), Docker/real MongoDB replica set (Docker unavailable in this environment), restore drill. Authenticated passenger/staff E2E journeys still need `server/` + Atlas.

---

## 1. Architecture & Contract Verification

| Area | Status | Notes |
|---|---|---|
| **Separate `client/` and `server/`** | Verified | Independent `npm` projects (`ADR-0012`); zero monorepo workspace coupling. |
| **OpenAPI 3.1 Contract Sync** | Verified | `client/src/lib/api-types.generated.ts` generated from `docs/openapi.yaml` and checked in `.github/workflows/ci.yml`. |
| **No Payment/Card Fields in v1** | Verified | `ADR-0001` enforced; `paymentRequired: false` on booking and `refundIssued: false` on cancellation. |
| **Money, Time, Identifiers** | Verified | Integer `poisha` (`BDT`), UTC storage with `Asia/Dhaka` presentation, UUIDv7 `_id` strings. |

---

## 2. Security & OWASP ASVS Level 2 Checklist

| Control | Implementation | Verification |
|---|---|---|
| **Deny-by-default AuthN/AuthZ** | Global `AuthGuard` + `@Roles(...)` + `@Public()` | `server/test/security.e2e-spec.ts` |
| **Session & Password Security** | Better Auth + `@better-auth/mongo-adapter`, Argon2id, `httpOnly`/`Secure`/`SameSite` cookies, `jwt` plugin | `server/src/modules/identity/` |
| **Operator Scope & IDOR Prevention** | `operatorId` derived from `operator_memberships` on server; cross-operator requests rejected (`403`) | `server/test/security.e2e-spec.ts` |
| **Last-Admin Protection** | `PATCH /api/v1/admin/users/{id}/role` rejects demoting the final active admin (`422 LAST_ADMIN_PROTECTED`) | `server/test/security.e2e-spec.ts` |
| **NoSQL Injection Prevention** | `QuerySanitizerPipe` rejects keys starting with `$` or containing `.` (`400`) | `server/test/security.e2e-spec.ts` |
| **Cron Job Protection** | `POST /api/v1/internal/jobs/notifications/dispatch` requires constant-time `CRON_SECRET` (`401` on missing/invalid) | `server/test/security.e2e-spec.ts` |
| **Security Headers & Strict CORS** | `CSP`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, prod `HSTS`, explicit `allowedOrigins` | `server/src/main.ts`, `client/next.config.mjs`, `server/test/security.e2e-spec.ts` |

---

## 3. Alerting & Observability Thresholds

1. **API 5xx Error Rate:** Alert when 5xx rate exceeds `1%` over a 5-minute window on Vercel `server/` logs.
2. **Latency (p95):** Alert when `POST /api/v1/bookings` or `GET /api/v1/trips` p95 exceeds `1500 ms` over 5 minutes.
3. **Outbox Backlog:** Alert when `notification_outbox` `pending` / `retry` rows older than 5 minutes exceed threshold or any row reaches `dead_letter`.
4. **Health Probes:** Monitor `GET /api/v1/health/live` and `GET /api/v1/health/ready` (`503` when MongoDB replica set is unreachable).

---

## 4. Backup, PITR Restore Drill & Rollback Runbook

### MongoDB Atlas PITR Restore Drill (Pre-Launch Required)
1. Confirm MongoDB Atlas Continuous Cloud Backup (PITR) is enabled on the production cluster.
2. Trigger a PITR restore into an isolated **non-production** staging cluster at a recent timestamp `T`.
3. Point a staging `server/` preview instance at the restored cluster and verify:
   - `GET /api/v1/health/ready` returns `200`.
   - `npm run db:indexes --prefix server` reports all required indexes present (including partial unique index on `seat_allocations`).
   - Sample trip search and booking read queries succeed with expected counts.
4. Record restore duration (RTO) and verified timestamp (RPO) before production cutover.

### Independent Vercel Rollback Procedure
1. **API (`server/`):** In Vercel Dashboard → `railway-ticket-server` → Deployments, select the previous known-good deployment and click **Promote to Production**.
2. **Web (`client/`):** In Vercel Dashboard → `railway-ticket-client` → Deployments, select the previous known-good deployment and click **Promote to Production**.
3. **Database:** Schema/index changes follow backward-compatible expand → backfill → enforce → contract ordering; never drop columns/indexes required by the immediately preceding deployment.

---

## 5. Remaining Pre-Production Launch Gates

1. **Live MongoDB Replica-Set Integration & Load Test (`T-502`):** Execute `MongoBookingStoreAdapter` and `BetterAuthSessionVerifier` concurrency/index `explain()` verification against a live `rs0` MongoDB replica set (Docker or Atlas staging).
2. **Cross-Browser Playwright E2E + `axe-core` Accessibility Audit (`T-503`):** Run Playwright `search → book → cancel` and WCAG 2.1 AA audit against deployed `client/` + `server/` preview URLs.
3. **Open Business Rules (`TODO(Q-xxx)`):** Resolve remaining open questions in [scope-v1.md](product/scope-v1.md) (`Q-001`–`Q-019`) with the project owner prior to production traffic.
4. **MFA Enforcement (`Q-018`):** Enable mandatory MFA for `admin` and `operator` accounts before production launch unless risk is formally accepted.
