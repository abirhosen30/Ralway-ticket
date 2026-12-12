# Architecture Decision Records (ADRs)

> **Status:** Living document · **Owner:** Architecture · **Last updated:** 2026-12-12

This directory records the significant architectural and design decisions for the Railway Ticket Booking System. Accepted ADRs are historical records: never rewrite an accepted ADR—supersede it with a new ADR.

---

## Decision log

| ID | Title | Status | Related docs |
|---|---|---|---|
| [ADR-0001](ADR-0001-v1-scope-and-no-payments.md) | V1 scope, Bangladesh market, and no payments | Accepted | [scope-v1.md](../product/scope-v1.md), [vision.md](../product/vision.md) |
| [ADR-0002](ADR-0002-technology-stack.md) | Core technology stack and tooling | Superseded by [ADR-0012](ADR-0012-separate-client-server-and-openapi-contracts.md) | [README.md](../../README.md), [standards.md](../engineering/standards.md) |
| [ADR-0003](ADR-0003-modular-monolith.md) | Modular monolith API architecture | Proposed | [system-overview.md](../architecture/system-overview.md) |
| [ADR-0004](ADR-0004-mongodb-and-transactions.md) | MongoDB Atlas and transactional consistency | Proposed | [data-and-consistency.md](../architecture/data-and-consistency.md) |
| [ADR-0005](ADR-0005-rest-openapi-contracts.md) | Versioned REST API, OpenAPI, and generated client contracts | Proposed | [system-overview.md](../architecture/system-overview.md), [standards.md](../engineering/standards.md) |
| [ADR-0006](ADR-0006-operator-ready-tenancy.md) | Single-operator v1 with operator-ready tenancy | Proposed | [system-overview.md](../architecture/system-overview.md), [scope-v1.md](../product/scope-v1.md) |
| [ADR-0007](ADR-0007-outbox-and-async-notifications.md) | Transactional outbox for asynchronous notifications | Proposed | [data-and-consistency.md](../architecture/data-and-consistency.md), [system-overview.md](../architecture/system-overview.md) |
| [ADR-0008](ADR-0008-authentication-and-rbac.md) | Authentication, token lifecycle, and RBAC | Superseded by [ADR-0013](ADR-0013-better-auth-jwt-and-rbac.md) | [scope-v1.md](../product/scope-v1.md), [non-functional-requirements.md](../architecture/non-functional-requirements.md) |
| [ADR-0009](ADR-0009-vercel-and-atlas-deployment.md) | Vercel and MongoDB Atlas deployment in v1 | Accepted (updated by [ADR-0012](ADR-0012-separate-client-server-and-openapi-contracts.md)) | [system-overview.md](../architecture/system-overview.md), [scope-v1.md](../product/scope-v1.md) |
| [ADR-0010](ADR-0010-seat-inventory-and-capacity.md) | Seat inventory model and 100-seat v1 constraint | Proposed | [domain-model.md](../architecture/domain-model.md), [data-and-consistency.md](../architecture/data-and-consistency.md) |
| [ADR-0011](ADR-0011-money-time-identifiers.md) | Money, time, and identifier conventions | Proposed | [domain-model.md](../architecture/domain-model.md), [data-and-consistency.md](../architecture/data-and-consistency.md) |
| [ADR-0012](ADR-0012-separate-client-server-and-openapi-contracts.md) | Separate server and client projects with OpenAPI-first contracts | Accepted | [AGENTS.md](../../AGENTS.md), [README.md](../../README.md), [standards.md](../engineering/standards.md) |
| [ADR-0013](ADR-0013-better-auth-jwt-and-rbac.md) | Better Auth with MongoDB adapter, session cookies, JWT, and RBAC | Accepted | [scope-v1.md](../product/scope-v1.md), [system-overview.md](../architecture/system-overview.md), [04-database-design.md](../04-database-design.md) |

---

## Status definitions

- **Proposed:** Recommendation awaiting Phase 0 / reviewer approval.
- **Accepted:** Approved decision; implementation must follow it.
- **Superseded:** Replaced by a newer ADR (link the superseding ADR).
- **Deprecated:** Retained for history only; no longer applicable.

---

## ADR template

Copy this template when creating a new ADR (`ADR-xxxx-<short-kebab-title>.md`):

```markdown
# ADR-xxxx: <Title>

> **Status:** Proposed · **Date:** YYYY-MM-DD · **Owner:** <Role/Name>

## Context
What problem, constraint, or requirement drives this decision?

## Decision
What concrete choice are we making?

## Alternatives considered
What other options were evaluated and why were they not chosen?

## Consequences
What trade-offs, risks, operational impacts, or constraints result?

## Open dependencies / follow-ups
- Link related `Q-xxx` open questions or Phase 1/later tasks.
```
