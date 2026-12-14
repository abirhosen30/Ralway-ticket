# client/AGENTS.md

> **Scope:** Frontend application (`client/`) — Next.js (App Router, React, TypeScript `strict: true`, `npm`, separate Vercel deployment).
> **Root contract:** Always follow [../AGENTS.md](../AGENTS.md) first (including the active **Phase 1** scope, `TODO(Q-xxx)` non-invention policy, and `ADR-0001` no-payment v1 scope).

---

## 1. Architecture & Responsibilities

- **Independent project ([ADR-0012](../docs/decisions/ADR-0012-separate-client-server-and-openapi-contracts.md)):** Maintain `client/package.json`, `package-lock.json`, and `tsconfig.json` independently from `server/` (no monorepo workspaces).
- **Contract consumer:** Generate TypeScript API types and fetchers from [../docs/openapi.yaml](../docs/openapi.yaml) (`server/` is the contract authority). Do not duplicate or diverge from server API types manually.
- **UI & UX design:** Follow [../docs/06-ui-ux-design.md](../docs/06-ui-ux-design.md) for routes, dashboards, reusable components, loading/empty/success/error states, and responsive breakpoints.
- **No business logic in UI:** Never hardcode train capacity (`100`), fares, cancellation cut-offs, or seat-allocation rules; render server responses and treat seat availability as **advisory**.

---

## 2. Coding Standards

- **Next.js App Router ([standards.md](../docs/engineering/standards.md#11-frontend-standards)):** Default to React Server Components; use `'use client'` only for interactive islands (seat map, forms, auth client actions, polling).
- **Formatting & locale ([ADR-0011](../docs/decisions/ADR-0011-money-time-identifiers.md)):** Display schedule dates/times in `Asia/Dhaka` (`UTC+6`) and format integer `poisha` (`BDT`) via `Intl.NumberFormat` (never floats).
- **Localization (`Q-009`):** Externalize all user-facing strings into `i18n` message catalogs.
- **Validation & idempotency:** Validate forms with client Zod schemas aligned with `openapi.yaml`, map RFC 7807 `ProblemDetails.errors[]` to fields, and send a stable `Idempotency-Key` on booking creation, cancellation, and hold confirmation.

---

## 3. Security & Accessibility

- **Better Auth ([ADR-0013](../docs/decisions/ADR-0013-better-auth-jwt-and-rbac.md)):** Use `better-auth/client` with `credentials: "include"` (`httpOnly` cookies via `/api/*` rewrite or `crossSubDomainCookies`). **Never store session tokens or JWTs in `localStorage` or `sessionStorage`.**
- **No secrets or DB access:** Never embed server secrets, `CRON_SECRET`, or MongoDB credentials in `client/`, and never query MongoDB directly.
- **UI != Authorization:** Route/component guards are UX only; `server/` enforces RBAC, IDOR, and `operatorId` scope.
- **Accessibility (`NFR-037`–`NFR-042`):** Target WCAG 2.1 AA, keyboard operability (arrow/tab seat grid), `aria-live` status announcements, and **non-color-only** seat states (`○` / `✓` / `×`).

---

## 4. Testing & Documentation

- **Tests ([07-security-testing.md](../docs/07-security-testing.md#8-multi-layer-testing-strategy-agentsmd-11-adr-0012)):** Write Vitest + React Testing Library unit/component tests (forms, RFC 7807 errors, keyboard/ARIA seat map, `Intl` formatters) and Playwright + `axe-core` E2E tests (`TC-020`).
- **Docs & roadmap:** Implement tasks in server-before-client order per [../docs/08-development-roadmap.md](../docs/08-development-roadmap.md), and keep [../docs/06-ui-ux-design.md](../docs/06-ui-ux-design.md) and `client/README.md` current with changes.
