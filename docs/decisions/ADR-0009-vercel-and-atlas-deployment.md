# ADR-0009: Vercel and MongoDB Atlas deployment in v1

> **Status:** Accepted · **Date:** 2026-12-11 · **Owner:** Architecture / Operations

## Context
During initial planning, the architect noted the option of a separate long-running API host, while the project owner selected **Vercel** for both the Next.js web app and NestJS API alongside **MongoDB Atlas** ([scope-v1.md](../product/scope-v1.md#11-conflict-resolution-log)).

## Decision
Deploy both `apps/web` (Next.js) and `apps/api` (NestJS on Express) on **Vercel**, with **MongoDB Atlas** as the database, subject to strict serverless engineering constraints:

1. **Stateless functions:** No in-memory session state, local filesystem persistence, or in-memory locks across requests.
2. **Connection reuse:** Reuse MongoDB connections safely across warm serverless invocations and size pools to respect Atlas limits.
3. **No WebSockets in v1:** Availability uses request-time revalidation/polling rather than persistent socket connections.
4. **Bounded execution:** Keep request handlers within serverless duration limits; heavy reporting queries must be bounded, paginated, or precomputed.
5. **Scheduled work:** Background tasks (e.g., outbox delivery) use Vercel Cron or a dedicated worker (exact mechanism recorded in an ADR when implemented).
6. **Atlas access trade-off (risk):** Vercel's dynamic egress complicates static IP allowlisting; mitigate with TLS, least-privilege DB credentials per environment, strong secret management, and Atlas monitoring.

## Alternatives considered
- **Dedicated container/VM host (e.g., Fly.io, ECS, Cloud Run) for the API:** Deferred to avoid managing separate runtime infrastructure in v1; NestJS on Express keeps the API portable if migration is needed later.

## Consequences
- Fast preview deployments and unified hosting for v1.
- Cold starts, function timeouts, and Atlas connection ceilings must be monitored (`NFR-011`).
- **Revisit triggers:** Exceeding serverless timeout limits, WebSocket requirements, connection-pool exhaustion, or strict static-egress compliance needs.

## Open dependencies / follow-ups
- `Q-016` (real-time seat availability expectations vs request-time revalidation).
- Phase 1/4: confirm same-origin `/api/*` rewrite routing and background worker choice.
