# ADR-0005: Versioned REST API, OpenAPI, and shared contracts

> **Status:** Proposed · **Date:** 2026-12-11 · **Owner:** Architecture / Engineering

## Context
The Next.js web app and NestJS API are deployed as separate applications that must stay type-safe, prevent mass assignment or unvalidated inputs, handle network retries safely on bookings/cancellations, and return consistent machine-readable errors.

## Decision
1. **Versioned REST:** Expose all endpoints under `/api/v1` using plural resource nouns, ISO 8601 UTC timestamps, and bounded pagination with explicit filter/sort allowlists.
2. **Shared Zod contracts & OpenAPI:** Maintain shared request/response schemas, TypeScript types, and stable application error codes in `packages/contracts`. Strip unknown fields at the API boundary. Keep the OpenAPI specification synchronized and validated in CI.
3. **RFC 7807 Problem Details:** Return uniform error payloads (`type`, `title`, `status`, `detail`, stable `code`, and optional field validation details) without stack traces or raw database errors (`400` malformed, `422` semantically invalid, `409` conflict).
4. **Mandatory idempotency:** Require `Idempotency-Key` headers on booking creation and cancellation, scoped by actor and operation with payload-hash verification.

## Alternatives considered
- **GraphQL or tRPC-only:** Rejected in favor of standard versioned REST + OpenAPI for clear HTTP caching, status semantics, and industry-standard contract inspection.
- **Unshared DTO classes only in NestJS:** Rejected because it duplicates validation logic between `apps/api` and `apps/web`.

## Consequences
- Frontend and backend share exact validation rules and error codes.
- Breaking changes require a new API version (`/api/v2`) and migration notes.
- Request validation and idempotency storage add small overhead to write endpoints.

## Open dependencies / follow-ups
- `Q-013` (retention/TTL for `idempotency_keys`).
- Phase 1: bootstrap `packages/contracts` and RFC 7807 exception filter.
