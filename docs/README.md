# Documentation Index

> **Status:** Living document · **Owner:** Architecture · **Last updated:** 2026-12-12

This directory is the authoritative documentation for the Railway Ticket Booking System. It is written to be read by engineers, product owners, security reviewers, operators, and AI agents.

---

## How the documentation is organized

| Area | Documents | What it answers |
|---|---|---|
| Product | [Vision](product/vision.md), [V1 scope and requirements](product/scope-v1.md), [Glossary](product/glossary.md) | Why are we building this, what is in v1, what is explicitly out, and what language do we use? |
| Architecture | [System overview](architecture/system-overview.md), [Domain model](architecture/domain-model.md), [Data and consistency](architecture/data-and-consistency.md), [Non-functional requirements](architecture/non-functional-requirements.md) | How is the system structured, how do modules interact, how is data protected, and what quality attributes matter? |
| Engineering | [Standards](engineering/standards.md), [Security](engineering/security.md), [Testing](engineering/testing.md), [Git and review](engineering/git-and-review.md) | How do we write, review, test, and secure changes? |
| Operations | [Environments and deployment](operations/environments-and-deployment.md), [Observability](operations/observability.md) | How does the system run, deploy, recover, and report its health? |
| Decisions | [Decision log](decisions/README.md) | What important decisions were made, why, and what are the consequences? |
| Delivery | [Roadmap](roadmap.md) | What are the phases, dependencies, and gates? |
| Agent contract | [AGENTS.md](../AGENTS.md) | What must AI agents and contributors do before and during a change? |

---

## Recommended reading paths

### New contributor

1. [README](../README.md)
2. [AGENTS.md](../AGENTS.md)
3. [Vision](product/vision.md)
4. [V1 scope and requirements](product/scope-v1.md)
5. [System overview](architecture/system-overview.md)
6. [Engineering standards](engineering/standards.md)
7. [Security requirements](engineering/security.md)
8. [Decision log](decisions/README.md)

### Product owner

1. [Vision](product/vision.md)
2. [V1 scope and requirements](product/scope-v1.md) — especially the open questions.
3. [Roadmap](roadmap.md)
4. Relevant ADRs.

### Security reviewer

1. [Security requirements](engineering/security.md)
2. [Data and consistency](architecture/data-and-consistency.md)
3. [System overview](architecture/system-overview.md)
4. [ADR-0013: Better Auth, JWT, and RBAC](decisions/ADR-0013-better-auth-jwt-and-rbac.md)
5. [ADR-0009: Vercel and Atlas deployment](decisions/ADR-0009-vercel-and-atlas-deployment.md)
6. [ADR-0012: Separate server and client](decisions/ADR-0012-separate-client-server-and-openapi-contracts.md)

### AI agent

1. [AGENTS.md](../AGENTS.md) — mandatory.
2. [Documentation index](README.md) — this page.
3. The documents relevant to the task.
4. [Open questions](product/scope-v1.md#open-questions) before implementing any business rule.

---

## Document conventions

### Status labels

| Label | Meaning |
|---|---|
| **Draft** | Under discussion; not approved for implementation. |
| **Proposed** | A recommendation awaiting approval. |
| **Accepted** | Approved; implementation must follow it. |
| **Superseded** | Replaced by a newer decision or document. |
| **Deprecated** | Should no longer be used; retained for history. |

### Identifier conventions

| Prefix | Meaning | Master location |
|---|---|---|
| `FR-xxx` | Functional requirement | [V1 scope and requirements](product/scope-v1.md#functional-requirements) |
| `NFR-xxx` | Non-functional requirement | [Non-functional requirements](architecture/non-functional-requirements.md) |
| `Q-xxx` | Open question | [V1 scope and requirements](product/scope-v1.md#open-questions) |
| `A-xxx` | Assumption | [V1 scope and requirements](product/scope-v1.md#assumptions) |
| `ADR-xxxx` | Architecture decision record | [Decision log](decisions/README.md) |
| `R-xxx` | Risk | Where introduced; summarized in the relevant document |

### Business rules

The following rules are **not invented** by the engineering team:

- Cancellation eligibility, windows, partial cancellation, fees, and no-show handling.
- Refunds and any monetary movement.
- Fares, classes, discounts, taxes, rounding, and invoices.
- Seat/coach layouts, berth types, numbering, and selection restrictions.
- Schedule recurrence, stops, and timing rules.
- Booking hold/expiry policy.
- Required passenger data and identity verification.
- Notification channels, providers, templates, and triggers.
- Reporting KPIs and retention.
- Data retention and privacy policy.

If a document appears to define one of these without a cited decision or open-question resolution, treat it as a documentation defect and raise it.

### Documentation as part of the definition of done

A code change is not complete until the relevant documentation is updated:

- Product behavior → scope/requirements document.
- Architecture or technology → new or superseding ADR.
- Security behavior → security document.
- Operational behavior → operations documents.
- New unknown → open question with an owner and blocking status.

---

## ADR process

Architecture decisions are recorded as ADRs in [`decisions/`](decisions/). The process is:

1. Copy the ADR template from the [decision log](decisions/README.md#adr-template).
2. Assign the next sequential number.
3. Set the status to **Proposed**.
4. Describe context, decision, consequences, alternatives, and follow-ups.
5. Obtain approval from the project owner and relevant technical reviewers.
6. Change the status to **Accepted**.
7. If a decision changes later, create a new ADR and mark the old one **Superseded**.

Accepted ADRs are historical records. Do not rewrite them.

---

## Open-question process

1. Add the question to the [open questions table](product/scope-v1.md#open-questions) with a unique ID.
2. State why it matters and which work is blocked.
3. Assign an owner.
4. Record the answer as a decision or assumption when resolved.
5. Update dependent documents and ADRs.

An unanswered blocking question stops the dependent implementation work. It does not stop unrelated documentation or design work.

---

## Ownership and review

| Area | Owner | Reviewers |
|---|---|---|
| Product scope and business rules | TBD (Product Owner) | Operations, Legal/Compliance |
| Architecture and ADRs | TBD (Architecture) | Engineering, Security |
| Security | TBD (Security) | Architecture, Engineering |
| Operations and deployment | TBD (Operations) | Engineering, Security |
| Documentation quality | TBD (Architecture) | All contributors |

Ownership is currently unassigned. The project owner should assign named owners before Phase 1.

---

## Maintenance rules

- Keep documents short enough to be read in one sitting.
- Prefer links and tables over duplicated prose.
- Update the "Last updated" line when meaning changes.
- Do not leave contradictory statements across documents. If a change affects multiple documents, update them together.
- Date decisions; do not rely on "recently" or "currently" without context.
- Mark proposals clearly. Never present a proposal as an accepted fact.
