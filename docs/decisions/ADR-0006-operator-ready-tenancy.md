# ADR-0006: Single-operator v1 with operator-ready tenancy

> **Status:** Accepted · **Date:** 2026-12-11 (accepted 2026-12-12) · **Owner:** Architecture

## Context
V1 serves a single railway operator in Bangladesh, but the platform is intended to grow into multi-operator support without a database or codebase rewrite ([vision.md](../product/vision.md)). Retrofitting tenant isolation after launch is error-prone and risks data leaks.

## Decision
Model `Operator` as a first-class entity and enforce operator scoping from day one, without building multi-operator onboarding or marketplace features in v1:

1. **First-class tenancy:** `operators` and `operator_memberships` exist in v1.
2. **Scoped data & indexes:** All operator-owned collections (`stations`, `routes`, `trains`, `trips`, `fares`, `bookings`, etc.) carry `operatorId`. Natural-key unique indexes include `operatorId` (e.g., `(operatorId, code)`).
3. **Server-side enforcement:** Staff (`operator`) queries and mutations are scoped to the authenticated user's `operatorId` in the application/service layer—never trusting a client-supplied `operatorId`.
4. **Explicit platform admin:** `admin` access may span operators, and all admin actions are audited.

## Alternatives considered
- **Omit `operatorId` until v2:** Rejected because retrofitting schemas, indexes, and authorization checks across every collection is high-risk.
- **Database-per-operator:** Rejected for v1 because it complicates cross-database operations and conflicts with the single-logical-database-per-environment rule.

## Consequences
- Operator isolation can be proven immediately via tests (operator A cannot read or mutate operator B's data).
- V1 stays focused on single-operator workflows; onboarding/marketplace UI remains out of scope.

## Open dependencies / follow-ups
- `Q-012` (final operator/admin permission matrix), `Q-017` (future multi-operator timeline and isolation depth).
