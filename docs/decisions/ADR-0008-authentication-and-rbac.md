# ADR-0008: Authentication, token lifecycle, and RBAC

> **Status:** Superseded by [ADR-0013](ADR-0013-better-auth-jwt-and-rbac.md) · **Date:** 2026-12-11 · **Owner:** Security / Architecture

## Context
The platform serves passengers, operator staff, and administrators (`FR-001`, `FR-002`). Stateless Vercel serverless functions rule out in-memory sessions, while OWASP ASVS Level 2 targets require strong password hashing, token theft mitigation, and strict server-side authorization.

## Decision
Adopt the following authentication and authorization model:

1. **Credentials & hashing:** Email + password hashed with **Argon2id** using benchmarked, OWASP-aligned parameters. Generic failure messages on auth endpoints plus rate limiting via a serverless-compatible shared store.
2. **Token lifecycle:**
   - Short-lived **JWT access tokens** sent as `Authorization: Bearer` headers (never stored in `localStorage`).
   - **Rotating refresh tokens** delivered in `httpOnly`, `Secure`, `SameSite` cookies, stored **hashed** in `refresh_tokens` with token-family reuse detection and explicit revocation on logout or reuse.
   - Prefer same-origin routing (`/api/*` rewrite on Vercel) so refresh cookies remain first-party; enforce CSRF protections on cookie-based state-changing endpoints.
3. **Authorization (RBAC + scope):** Deny by default. Enforce role (`passenger`, `operator`, `admin`), object-level ownership (IDOR prevention), and `operatorId` scope in the **application/service layer**, not only in UI or route guards.
4. **Privileged accounts & audit:** Record privileged and auth-critical actions in `audit_events`. Require MFA for `admin` and `operator` accounts before production launch unless risk is formally accepted.

## Alternatives considered
- **Stateful server sessions in memory:** Incompatible with Vercel serverless scaling.
- **Storing JWTs/refresh tokens in `localStorage`:** Rejected due to XSS token-exfiltration risk.

## Consequences
- Every non-public endpoint requires explicit auth + role/scope verification and negative tests.
- Refresh-token rotation requires atomic database updates and clock-skew discipline.

## Open dependencies / follow-ups
- `Q-012` (exact operator/admin permission matrix), `Q-018` (email verification, password reset, MFA scope).
