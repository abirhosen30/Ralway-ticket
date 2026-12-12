# Non-Functional Requirements

> **Status:** Proposed · **Owner:** Architecture/Operations · **Last updated:** 2026-12-11

This document defines the quality attributes the system must satisfy. Numeric targets marked **Proposed** are engineering recommendations awaiting project-owner approval; they are not contractual SLAs until accepted.

---

## 1. How to read this document

- **Target** = the desired level.
- **Status** = `Proposed`, `Accepted`, or `TBD`.
- **Verification** = how the requirement will be demonstrated.
- A target without an approved number remains TBD; it must not be treated as guaranteed.

The system has one non-negotiable correctness requirement: **no double booking**. Everything else can be tuned, but this cannot.

---

## 2. Availability and reliability

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-001 | Passenger web and API availability | 99.5% monthly (proposed) | Proposed | Uptime monitoring, incident review |
| NFR-002 | No single point of failure in the data layer | Atlas replica set with automated failover | Proposed | Atlas configuration review, failover test |
| NFR-003 | Graceful degradation | Search may degrade before booking; booking must fail closed | Proposed | Failure-mode tests |
| NFR-004 | Recoverability | Documented RPO/RTO and tested restore | TBD | Restore drill |
| NFR-005 | Deployment safety | Zero-downtime or near-zero-downtime deploys; rollback available | Proposed | Deployment exercise |

**Notes:**

- Vercel and Atlas are external dependencies. Their availability constrains the system.
- The booking path must never report success unless the transaction committed.
- If the database is unavailable, booking and cancellation must fail with a clear retryable error, not a partial success.

---

## 3. Performance

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-006 | Journey search latency | p95 ≤ 500 ms server-side under expected load (proposed) | Proposed | Load test, APM/metrics |
| NFR-007 | Availability/seat-map latency | p95 ≤ 400 ms server-side (proposed) | Proposed | Load test |
| NFR-008 | Booking creation latency | p95 ≤ 1,000 ms server-side excluding client network (proposed) | Proposed | Load test |
| NFR-009 | Cancellation latency | p95 ≤ 800 ms server-side (proposed) | Proposed | Load test |
| NFR-010 | Report query latency | Bounded; heavy reports precomputed or asynchronous | Proposed | Query plan and load test |
| NFR-011 | Cold-start impact | Acceptable for v1; measured and monitored | Proposed | Synthetic checks |

**Important:** Serverless cold starts and Atlas latency affect these targets. Targets must be validated against the chosen Vercel plan and Atlas tier.

---

## 4. Scalability and capacity

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-012 | Trip capacity | 100 bookable seats per train in v1, modeled as data | Accepted | Catalog/inventory tests |
| NFR-013 | Horizontal scaling | Stateless API instances; no in-memory coordination | Proposed | Architecture review |
| NFR-014 | Traffic scale | Define expected daily bookings, peak concurrency, and search volume | TBD | Business input |
| NFR-015 | Database growth | Plan for bookings, allocations, audit, and outbox volume | TBD | Capacity model |
| NFR-016 | Reporting load isolation | Reports do not degrade booking latency | Proposed | Load test, read models |

**Notes:**

- The system must not assume a single API instance.
- Seat allocation correctness must hold across concurrent instances.
- Do not introduce queues or microservices until a measured need exists.

---

## 5. Consistency and integrity

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-017 | No double booking | Zero active duplicate allocations per trip/seat | Required | Concurrency tests, monitoring |
| NFR-018 | Atomic booking | Booking, allocations, audit, and outbox commit together | Required | Integration tests |
| NFR-019 | Atomic cancellation | Cancellation and seat release commit together | Required | Integration tests |
| NFR-020 | Idempotency | Retried booking/cancellation does not duplicate effects | Required | API tests |
| NFR-021 | Audit integrity | Audit records are append-only | Required | Code review, access controls |
| NFR-022 | Operator isolation | No cross-operator data access | Required | Authorization tests |
| NFR-023 | Historical accuracy | Bookings preserve snapshotted trip/fare data | Required | Domain tests |

---

## 6. Security and privacy

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-024 | Secure authentication | Better Auth (Argon2id, `httpOnly` session cookies + JWT plugin), rate limiting | Required | Security tests, review |
| NFR-025 | Authorization | Deny by default; server-side role and object-level checks | Required | Role/endpoint test matrix |
| NFR-026 | Input safety | Validate all input; prevent NoSQL injection and mass assignment | Required | Security tests |
| NFR-027 | Transport security | TLS everywhere; HSTS | Required | Configuration review |
| NFR-028 | Data at rest | Atlas encryption at rest; least-privilege DB user | Required | Atlas review |
| NFR-029 | Secrets | No secrets in code or logs; environment-managed | Required | Secret scanning |
| NFR-030 | PII protection | Minimize collection, redact logs, restrict access | Required | Review and tests |
| NFR-031 | Auditability | Privileged and booking actions recorded | Required | Audit tests |
| NFR-032 | Security baseline | OWASP ASVS Level 2 (proposed) | Proposed | Checklist/review |
| NFR-033 | Privileged MFA | MFA for admin/operator before production | Proposed | Configuration review |
| NFR-034 | Vulnerability management | Dependency scanning and timely remediation | Proposed | CI and review |
| NFR-035 | Privacy compliance | Bangladesh legal/privacy review completed | TBD | Legal sign-off |
| NFR-036 | No card data | No payment data collected in v1 | Required | Scope and data review |

Full details: [Security Requirements](../engineering/security.md).

---

## 7. Accessibility and usability

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-037 | Accessibility | WCAG 2.1 AA for the passenger journey | Proposed | Automated checks, manual audit |
| NFR-038 | Keyboard operability | All interactive flows usable by keyboard | Proposed | Manual testing |
| NFR-039 | Screen-reader support | Meaningful labels, errors, and status announcements | Proposed | Assistive-technology testing |
| NFR-040 | Responsive design | Usable on common mobile, tablet, and desktop widths | Proposed | Browser/viewport testing |
| NFR-041 | Localization readiness | User-facing strings externalized | Proposed | Code review |
| NFR-042 | Language support | Bengali and/or English confirmed | TBD (Q-009) | Product decision |

---

## 8. Observability and operability

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-043 | Structured logs | JSON logs with correlation ID and no PII | Required | Log review |
| NFR-044 | Health checks | Liveness and readiness endpoints | Required | Deployment test |
| NFR-045 | Metrics | Request rate, errors, latency, DB health, booking outcomes | Proposed | Dashboard review |
| NFR-046 | Alerting | Actionable alerts for 5xx, latency, DB saturation, notification backlog | Proposed | Alert drill |
| NFR-047 | Audit visibility | Admin can query approved audit records | Required | Functional test |
| NFR-048 | Runbooks | Incident and recovery procedures documented | Proposed | Review/drill |

Full details: [Observability](../operations/observability.md).

---

## 9. Backup, restore, and disaster recovery

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-049 | Backup coverage | Atlas backups include bookings, allocations, audit | Required | Atlas configuration |
| NFR-050 | Restore drill | Successful restore into a non-production environment | Required before launch | Drill record |
| NFR-051 | RPO | Defined and approved | TBD | Business decision |
| NFR-052 | RTO | Defined and approved | TBD | Business decision |
| NFR-053 | Retention | Approved retention for bookings, audit, PII, outbox | TBD (Q-013) | Legal/product decision |

---

## 10. Maintainability and delivery

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-054 | Type safety | Strict TypeScript across API and web | Required | CI typecheck |
| NFR-055 | Test coverage | Critical invariants covered; coverage threshold agreed | Proposed | CI and review |
| NFR-056 | Module boundaries | No cross-module collection access; no cycles | Required | Architecture tests/review |
| NFR-057 | API contract | OpenAPI current; breaking changes versioned | Required | Contract checks |
| NFR-058 | Documentation | Decisions, runbooks, and open questions current | Required | Review |
| NFR-059 | CI quality gates | Lint, typecheck, tests, build, secret scan | Required | CI configuration |
| NFR-060 | Dependency hygiene | Lockfile committed; new dependencies reviewed | Required | Review |

---

## 11. Cost and sustainability

| ID | Requirement | Target | Status | Verification |
|---|---|---|---|---|
| NFR-061 | Cost visibility | Vercel and Atlas usage monitored | Proposed | Billing review |
| NFR-062 | No premature infrastructure | Avoid idle clusters/services without a measured need | Proposed | Architecture review |
| NFR-063 | Query efficiency | Indexed, bounded queries to control Atlas cost | Required | Index/query review |

---

## 12. Constraints and risks

| Constraint / risk | Impact | Mitigation |
|---|---|---|
| Vercel serverless execution limits | Long reports/jobs may time out | Precompute, paginate, use cron/worker |
| No WebSockets | Real-time seat updates unavailable | Request-time revalidation; polling |
| Atlas connection limits | Serverless concurrency can exhaust connections | Connection reuse; pool sizing; Atlas tier review |
| Atlas network access from Vercel | Dynamic egress complicates IP allowlisting | Strong credentials, TLS, least privilege, monitor; revisit if needed |
| No payments | No monetary refunds; cancellation is seat-only | Clear UX; future ADR for payments |
| Incomplete business rules | Wrong assumptions would create rework | Open-question gate |
| Small team | Operational overhead must stay low | Modular monolith, managed services |
| Bangladesh legal review | Compliance uncertainty | Legal review before launch |

---

## 13. Verification plan

Before launch, verify at minimum:

1. Concurrency test proving no double allocation.
2. Authorization matrix tests for every role/endpoint pair.
3. Booking and cancellation integration tests against a real Atlas-compatible replica set.
4. Load test at the agreed peak concurrency.
5. Dependency and secret scans.
6. Accessibility audit for the passenger journey.
7. Backup restore drill.
8. Alert and incident-response drill.
9. Security review against the threat model.
10. Rollback exercise for web, API, and data changes.

The launch checklist is maintained in the roadmap and operations documents.

---

## 14. Open NFR decisions

| Question | Impact | Owner |
|---|---|---|
| Expected traffic and peak concurrency | Capacity, Atlas tier, Vercel plan, performance targets | Business/Operations |
| Availability target and support hours | SLO, on-call, cost | Business |
| RPO/RTO | Backup strategy and cost | Business/Operations |
| Accessibility target and audit requirement | UI scope and launch gate | Product |
| Languages and localization | UI scope and content | Product |
| Retention and privacy rules | Storage, deletion, legal | Legal/Product |
| Reporting KPIs and refresh expectations | Read models, cost | Operations |
| MFA scope | Auth scope and security | Product/Security |

These are tracked as open questions in [V1 Scope and Requirements](../product/scope-v1.md#open-questions) where applicable.
