# ADR-0005: Versioned REST API, OpenAPI, and generated client contracts

> **Status:** Accepted · **Date:** 2026-12-11 (updated & accepted 2026-12-12) · **Owner:** Architecture / Engineering

## Context
The Next.js `client/` app and NestJS `server/` API are maintained and deployed as separate, non-monorepo applications ([ADR-0012](ADR-0012-separate-client-server-and-openapi-contracts.md)) that must stay type-safe, prevent mass assignment or unvalidated inputs, handle network retries safely on bookings/cancellations, and return consistent machine-readable errors.

## Decision
1. **Versioned REST:** Expose domain endpoints under `/api/v1` using plural resource nouns, ISO 8601 UTC timestamps, and bounded pagination with explicit filter/sort allowlists.
2. **OpenAPI-first contracts & validation:** `server/` validates boundary inputs with Zod/DTOs (stripping unknown fields) and generates the authoritative OpenAPI specification (`openapi.json`) plus stable application error codes. `client/` generates TypeScript API types and request helpers directly from the OpenAPI spec and keeps CI checks enforcing synchronization.
3. **RFC 7807 Problem Details:** Return uniform error payloads (`type`, `title`, `status`, `detail`, stable `code`, and optional field validation details) without stack traces or raw database errors (`400` malformed, `422` semantically invalid, `409` conflict).
4. **Mandatory idempotency:** Require `Idempotency-Key` headers on booking creation and cancellation, scoped by actor and operation with payload-hash verification.

## Alternatives considered
- **GraphQL or tRPC-only:** Rejected in favor of standard versioned REST + OpenAPI for clear HTTP caching, status semantics, and industry-standard contract inspection.
- **Monorepo shared workspace package (`packages/contracts`):** Superseded by [ADR-0012](ADR-0012-separate-client-server-and-openapi-contracts.md) in favor of separate `server/` and `client/` projects using OpenAPI-first codegen.

## Consequences
- `server/` owns the contract definition via OpenAPI; `client/` consumes generated types without workspace package coupling.
- Breaking changes require a new API version (`/api/v2`) and migration notes.
- Request validation and idempotency storage add small overhead to write endpoints.

## Open dependencies / follow-ups
- `Q-013` (retention/TTL for `idempotency_keys`).
- Phase 1: bootstrap OpenAPI export in `server/`, OpenAPI type generation in `client/`, and the RFC 7807 exception filter.
