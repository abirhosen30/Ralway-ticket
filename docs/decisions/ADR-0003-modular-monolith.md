# ADR-0003: Modular monolith API architecture

> **Status:** Accepted · **Date:** 2026-12-11 (accepted 2026-12-12) · **Owner:** Architecture

## Context
The API must handle tightly coupled transactional invariants (booking creation, seat allocation, audit, and outbox writes) while remaining maintainable as modules grow (`identity`, `operators`, `passengers`, `catalog`, `scheduling`, `inventory`, `bookings`, `notifications`, `reporting`, `audit`, `platform`).

## Decision
Build the NestJS API as a **single deployable modular monolith** with enforced module and layer boundaries ([system-overview.md](../architecture/system-overview.md)):

1. **Collection ownership:** Each module owns its MongoDB collections. No module may import another module's Mongoose schemas or repositories directly.
2. **Explicit communication:** Cross-module operations go through exported application services, domain ports, or domain events. Circular module dependencies are forbidden.
3. **Layered module layout:** Inside `modules/<module>/`, separate `api/`, `application/`, `domain/`, and `infrastructure/`. `domain/` must not import NestJS, Mongoose, Express, or HTTP types.
4. **Minimal shared kernel:** Only cross-cutting primitives (IDs, money, time, errors, pagination, result types)—no business logic.

## Alternatives considered
- **Microservices:** Rejected due to distributed transaction overhead (sagas), operational complexity on a small team, and serverless latency penalties.
- **Unstructured MVC/CRUD services:** Rejected because cross-collection coupling makes booking invariants and future multi-operator extraction brittle.

## Consequences
- Booking and cancellation can commit across `bookings`, `inventory`, `audit`, and `notifications` in a single MongoDB transaction.
- Modules can be extracted into separate services later if scaling or team structure demands it.
- Discipline is required in code review and lint/architecture checks to prevent cross-module schema imports.

## Open dependencies / follow-ups
- Phase 1: scaffold module directory structure and add boundary lint rules.
