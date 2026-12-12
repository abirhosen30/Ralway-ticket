# ADR-0013: Better Auth with MongoDB adapter, session cookies, JWT, and RBAC

> **Status:** Accepted · **Date:** 2026-12-12 · **Owner:** Security / Architecture · **Supersedes:** [ADR-0008](ADR-0008-authentication-and-rbac.md)

## Context
[ADR-0008](ADR-0008-authentication-and-rbac.md) originally specified custom authentication endpoints using Argon2id, short-lived custom JWT access tokens, and a custom `refresh_tokens` collection. With separate `server/` and `client/` deployments ([ADR-0012](ADR-0012-separate-client-server-and-openapi-contracts.md)), the project owner has selected **Better Auth** for authentication, using `httpOnly` session cookies and JWT support while preserving OWASP ASVS Level 2 security requirements, Argon2id password hashing, MongoDB Atlas persistence, RBAC (`passenger`, `operator`, `admin`), operator scoping, and MFA readiness (`Q-018`).

## Decision
Adopt **Better Auth** mounted inside `server/` (NestJS) backed by MongoDB Atlas:

1. **Server-side authority and MongoDB adapter:**
   - Mount Better Auth inside `server/` using `@better-auth/mongo-adapter` and the NestJS integration so `server/` remains the single authority over MongoDB collections, transactions, authorization, and audit logging.
   - Disable NestJS's default global body parser where Better Auth handles `/api/auth/*` routes (or preserve raw request payloads per Better Auth's NestJS integration requirements) so Better Auth parses auth payloads safely.
   - Auth collections (`users`, `sessions`, `accounts`, `verifications`, and `jwks` / `two_factors` when enabled) belong to the `identity` module boundary.
2. **Credentials and Argon2id hashing:**
   - Enable email + password authentication and override Better Auth's default `scrypt` hasher with **Argon2id** (`argon2` with benchmarked, OWASP-aligned parameters) via `emailAndPassword.password.hash` and `verify`.
   - Enforce generic error messages and rate limiting via a serverless-compatible shared store on authentication endpoints.
3. **Hybrid `httpOnly` session cookies and JWT support:**
   - Primary browser authentication uses Better Auth's signed `httpOnly`, `Secure`, `SameSite` session cookie (`session_token`) backed by MongoDB `sessions`, supporting immediate server-side revocation on logout, password reset, or role/account disablement.
   - Enable Better Auth **JWT** capabilities:
     - `session.cookieCache` with `strategy: "jwt"` (short `maxAge`) to minimize database reads on routine session checks while keeping critical mutations/revocations authoritative.
     - Better Auth **`jwt` plugin** (`/api/auth/token` and JWKS verification) to issue short-lived JWKS-signed JWTs when stateless Bearer verification is needed by Next.js Server Components or API consumers.
   - Never store session tokens or JWTs in `localStorage` or `sessionStorage`.
4. **Separate Vercel deployment & cookie/CORS topology:**
   - Prefer same-site routing (either Next.js `/api/*` rewrite to `server/` or custom subdomains such as `app.<domain>` and `api.<domain>` with `crossSubDomainCookies` enabled) so session cookies remain first-party (`SameSite=Lax`).
   - When separate origins are used (including Vercel preview URLs), configure explicit `trustedOrigins` in Better Auth, explicit CORS `origin` allowlist with `credentials: true` (never `*`), `SameSite=None; Secure; HttpOnly`, and origin/CSRF protection on state-changing requests.
5. **RBAC, operator scoping, and MFA:**
   - Use Better Auth's `admin` plugin / typed `role` field (`passenger`, `operator`, `admin`) for user/role administration (`FR-011`), and Better Auth's `twoFactor` plugin for TOTP MFA (`admin` and `operator` accounts before production launch unless risk is formally accepted, `Q-018`).
   - Deny by default on all non-public `/api/v1` endpoints. Enforce role checks, object-level ownership (IDOR prevention), and `operatorId` scoping via `operator_memberships` in the **application/service layer**—never rely solely on UI visibility or route-level defaults.
   - Emit immutable `audit_events` for privileged, role-changing, and booking-state actions.

## Alternatives considered
- **Custom Argon2id + JWT + `refresh_tokens` rotation ([ADR-0008](ADR-0008-authentication-and-rbac.md)):** Superseded per project-owner decision to adopt Better Auth's maintained session, plugin, and security lifecycle instead of building and maintaining bespoke auth flows.
- **Hosting Better Auth inside Next.js `client/` as a BFF:** Rejected because keeping Better Auth in `server/` preserves single-owner MongoDB collections, unified audit logging, and strict server-side module boundaries.
- **Bearer tokens stored in `localStorage`:** Rejected due to XSS token-exfiltration risk (`AGENTS.md` §10).

## Consequences
- Custom `refresh_tokens` collection and custom login/refresh/logout controllers are replaced by Better Auth-managed collections (`sessions`, `accounts`, `verifications`, `jwks`) and `/api/auth/*` handlers inside `server/`.
- NestJS guards/middleware integrate with Better Auth session/JWT extraction and map user identity to application-layer RBAC and `operator_memberships`.
- Preview and production deployments across two Vercel projects require explicit `BETTER_AUTH_URL`, `trustedOrigins`, CORS allowlists, and cookie attribute configuration.

## Open dependencies / follow-ups
- `Q-012` (exact operator/admin permission matrix), `Q-018` (email verification, password reset, MFA scope).
- Phase 1: configure Better Auth with `@better-auth/mongo-adapter`, custom Argon2id password hooks, `jwt` + `admin` plugins, and cross-origin/same-site Vercel configuration.
