# server/AGENTS.md

> **Scope:** Backend API (`server/`) — NestJS (Express adapter, TypeScript `strict: true`, `npm`, Better Auth, Mongoose + MongoDB Atlas, separate Vercel deployment).
> **Root contract:** Always follow [../AGENTS.md](../AGENTS.md) first (including the **Phase 0 hard stop**, `TODO(Q-xxx)` non-invention policy, and `ADR-0001` no-payment v1 scope).

---

## 1. Architecture & Responsibilities

- **Modular monolith ([ADR-0003](../docs/decisions/ADR-0003-modular-monolith.md)):** Organize `server/src/modules/<module>/` into `api/`, `application/`, `domain/`, and `infrastructure/`.
  - `domain/` must **never** import NestJS, Mongoose, Express, or HTTP types.
  - Each module owns its MongoDB collections; no cross-module schema/repository imports or circular dependencies.
- **Database authority ([../docs/04-database-design.md](../docs/04-database-design.md)):** Follow the exact collection ownership, UUIDv7 `_id` strings, integer `poisha` (`BDT`), UTC timestamps, `Asia/Dhaka` `YYYY-MM-DD` schedule dates, `legIndexes` partial unique index, `$jsonSchema` validators, and `autoIndex: false` migration rules.
- **API contract authority ([../docs/05-api-design.md](../docs/05-api-design.md), [../docs/openapi.yaml](../docs/openapi.yaml)):** Expose `/api/v1/*` REST resources, return RFC 7807 `application/problem+json` errors with stable `code`s, and regenerate OpenAPI so `client/` stays in sync ([ADR-0012](../docs/decisions/ADR-0012-separate-client-server-and-openapi-contracts.md)).

---

## 2. Coding Standards & Serverless Rules

- **Strict TypeScript ([standards.md](../docs/engineering/standards.md)):** No implicit `any`, no `console.log` (use structured JSON logging with `correlationId` and PII redaction), and validate all env vars at startup with Zod (no secret defaults).
- **Transactions & concurrency ([ADR-0004](../docs/decisions/ADR-0004-mongodb-and-transactions.md)):** Booking creation and cancellation run in single MongoDB multi-document ACID transactions. Map duplicate-key (`E11000`) seat conflicts to `409 Conflict`, enforce `Idempotency-Key`, and never call external services inside a transaction.
- **Async side effects ([ADR-0007](../docs/decisions/ADR-0007-outbox-and-async-notifications.md)):** Write `notification_outbox` and append-only `audit_events` in the same transaction; deliver asynchronously via `cronAuth` jobs.
- **Stateless Vercel execution ([ADR-0009](../docs/decisions/ADR-0009-vercel-and-atlas-deployment.md)):** Reuse pooled MongoDB connections across warm invocations; no in-memory locks/sessions, local filesystem persistence, or WebSockets.

---

## 3. Security & Authorization

- **Better Auth ([ADR-0013](../docs/decisions/ADR-0013-better-auth-jwt-and-rbac.md)):** Mount Better Auth (`/api/auth/*`) with `@better-auth/mongo-adapter`, custom **Argon2id** password hashing, signed `httpOnly`/`Secure`/`SameSite` cookies, `cookieCache` (`strategy: "jwt"`), `jwt` plugin, `admin` & `twoFactor` plugins, explicit `trustedOrigins`, and CORS `credentials: true` allowlist.
- **Deny by default & scoping:** Enforce role, IDOR (`userId`), and server-derived `operatorId` (`operator_memberships`) in the **application/service layer**; ignore client-supplied `operatorId` for staff.
- **Input & query safety ([07-security-testing.md](../docs/07-security-testing.md)):** Strip unknown fields (`additionalProperties: false`), reject `$`-prefixed and unexpected dotted keys, allowlist filters/sorts, bound pagination (`limit <= 100`), and enforce `maxTimeMS` on reports/audit queries.
- **No payments in v1 ([ADR-0001](../docs/decisions/ADR-0001-v1-scope-and-no-payments.md)):** Never add payment gateways, refund workflows, or card/PAN/CVV fields.

---

## 4. Testing & Documentation

- **Tests ([07-security-testing.md](../docs/07-security-testing.md#8-multi-layer-testing-strategy-agentsmd-11-adr-0012)):** Unit tests (`domain/` pure Jest `*.spec.ts`), real MongoDB **replica-set** integration & concurrency tests (`TC-001`–`TC-006`, never mocked), Supertest + OpenAPI contract tests, and positive/negative `(role × endpoint)` security matrix tests.
- **Docs & roadmap:** Execute tasks per [../docs/08-development-roadmap.md](../docs/08-development-roadmap.md) and update [../docs/04-database-design.md](../docs/04-database-design.md), [../docs/05-api-design.md](../docs/05-api-design.md), [../docs/openapi.yaml](../docs/openapi.yaml), and ADRs in the same change.
