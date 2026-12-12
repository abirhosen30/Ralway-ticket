# Environments, Configuration & Deployment

> **Status:** Accepted · **Owner:** Operations / Architecture · **Last updated:** 2026-12-12

Related documents: [ADR-0009](../decisions/ADR-0009-vercel-and-atlas-deployment.md) · [ADR-0012](../decisions/ADR-0012-separate-client-server-and-openapi-contracts.md) · [ADR-0013](../decisions/ADR-0013-better-auth-jwt-and-rbac.md) · [03-architecture.md](../03-architecture.md) · [07-security-testing.md](../07-security-testing.md)

---

## 1. Environments & Hosting Topology

| Environment | `client/` (Next.js) | `server/` (NestJS) | Database (MongoDB Replica Set) | Data Policy |
|---|---|---|---|---|
| **Local** | `npm run dev` (`http://localhost:3000`) | `npm run start:dev` (`http://localhost:4000`) | Local Docker MongoDB replica set (`rs0`) | Synthetic seed data only |
| **Preview** | Vercel preview project (`root: client`) | Vercel preview project (`root: server`) | Dedicated Atlas preview DB | Synthetic data only; zero production PII |
| **Production** | Vercel prod project (`root: client`) | Vercel prod project (`root: server`) | MongoDB Atlas production cluster (PITR enabled) | Production data; least-privilege DB user |

## 2. Phase 1 Operational Decisions

1. **Same-site routing:** `client/` prefers Next.js `rewrites` for `/api/auth/*` and `/api/v1/*` proxied to `server/` so Better Auth cookies stay first-party (`SameSite=Lax`). Separate preview origins use explicit `CORS_ALLOWED_ORIGINS` (`credentials: true`), `BETTER_AUTH_TRUSTED_ORIGINS`, and `SameSite=None; Secure; HttpOnly`.
2. **Shared serverless rate limiting:** Backed by a MongoDB counter collection behind a `RateLimiterPort` abstraction in v1 (avoids premature Redis infrastructure; swappable via the port if traffic warrants).
3. **Background jobs:** Authenticated Vercel Cron invoking `/api/v1/internal/jobs/*` with `CRON_SECRET` (`cronAuth`).

## 3. Environment Variable Inventory (No Secret Defaults)

### `server/` (`server/.env.example`)
| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | Yes | `development` \| `test` \| `production` |
| `PORT` | No | Local HTTP port (default `4000`) |
| `MONGODB_URI` | Yes | MongoDB Atlas / replica-set connection string (secret) |
| `MONGODB_DB_NAME` | Yes | Single logical DB name per environment |
| `BETTER_AUTH_SECRET` | Yes | High-entropy secret (>= 32 chars) signing sessions/cookies |
| `BETTER_AUTH_URL` | Yes | Canonical public URL of `server/` (or proxied base URL) |
| `CLIENT_ORIGIN` | Yes | Comma-separated explicit CORS / Better Auth `trustedOrigins` allowlist |
| `CRON_SECRET` | Yes | Shared secret authenticating `/api/v1/internal/jobs/*` |
| `LOG_LEVEL` | No | `debug` \| `info` \| `warn` \| `error` (default `info`) |

### `client/` (`client/.env.example`)
| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Yes | Base URL for browser API calls (e.g. `/api/v1` when proxied) |
| `API_PROXY_TARGET_URL` | Yes (SSR/rewrite) | Upstream `server/` origin for Next.js server rewrites (never exposed to browser) |

## 4. Rollback & Recovery Procedures

- **Application rollback:** Promote the previous known-good Vercel deployment separately for `client/` and/or `server/`.
- **Database changes:** Follow backward-compatible expand → backfill → enforce → contract order ([data-and-consistency.md](../architecture/data-and-consistency.md#16-change-and-deployment-order)); never deploy a destructive migration and dependent code in one irreversible step.
- **Backups:** Enable Atlas automated backups and PITR; complete a non-production restore drill (`NFR-050`) before production launch.
