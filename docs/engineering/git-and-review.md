# Git Workflow, Commits & Code Review

> **Status:** Accepted · **Owner:** Engineering · **Last updated:** 2026-12-12

Related documents: [AGENTS.md](../../AGENTS.md) · [Engineering Standards](standards.md) · [Security & Testing](../07-security-testing.md) · [Development Roadmap](../08-development-roadmap.md)

---

## 1. Branching & Commits

- **Trunk-based development:** Short-lived feature/fix branches off `main`/`master`; small, reviewable PRs scoped to one roadmap task (`T-xxx`).
- **Conventional Commits:** `<type>(<scope>): <imperative summary>` (e.g., `feat(server): add health probes`, `feat(client): add journey search form`, `docs(adr): accept ADR-0004`).
- **History safety:** Never force-push or rewrite shared history; ask before deleting branches, collections, or files you did not create.

## 2. Pull-Request Review Checklist

- [ ] Scope matches one task (`T-xxx`) with no unrelated refactors.
- [ ] `client/` and `server/` remain independent `npm` projects (`ADR-0012`); OpenAPI contract changes regenerate client types.
- [ ] `domain/` contains zero NestJS, Mongoose, Express, or HTTP imports.
- [ ] No hardcoded business rules (`100` seats, fares, cut-offs); unresolved rules remain `TODO(Q-xxx)`.
- [ ] Strict TypeScript, no `console.log`, no `process.env` scatter, no secrets/PII in code or logs.
- [ ] Tests pass: unit, real MongoDB replica-set integration/concurrency (where applicable), Supertest/contract, and authz negative tests.
- [ ] No v1 payment/card fields added (`ADR-0001`).
- [ ] Relevant docs and ADRs updated in the same change.
