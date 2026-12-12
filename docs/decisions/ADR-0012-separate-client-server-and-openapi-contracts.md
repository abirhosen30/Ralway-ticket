# ADR-0012: Separate server and client projects with OpenAPI-first contracts

> **Status:** Accepted · **Date:** 2026-12-12 · **Owner:** Architecture / Engineering · **Supersedes:** [ADR-0002](ADR-0002-technology-stack.md) · **Updates:** [ADR-0009](ADR-0009-vercel-and-atlas-deployment.md)

## Context
[ADR-0002](ADR-0002-technology-stack.md) originally specified a `pnpm` workspace monorepo (`apps/api`, `apps/web`, `packages/contracts`, `packages/config`). The project owner has decided to deploy and maintain **separate server and client projects** without a monorepo, using **`npm`** as the package manager and **Vercel** for both deployments ([ADR-0009](ADR-0009-vercel-and-atlas-deployment.md)).

Without a shared `packages/contracts` workspace package, the client and server still need a reliable, type-safe mechanism to prevent request/response contract drift.

## Decision
1. **Separate `server/` and `client/` projects (no monorepo):**
   - Replace the `pnpm` workspace layout (`apps/*`, `packages/*`) with two independent Node/TypeScript projects at the repository root:
     - `server/` — NestJS API (Express adapter), domain modules, Mongoose persistence, Better Auth ([ADR-0013](ADR-0013-better-auth-jwt-and-rbac.md)), OpenAPI generation, with its own `package.json`, `package-lock.json`, `tsconfig.json`, and ESLint/Prettier configuration.
     - `client/` — Next.js (App Router) web application, with its own `package.json`, `package-lock.json`, `tsconfig.json`, and ESLint/Prettier configuration.
   - Do not use `pnpm` workspaces, root package hoisting, or shared `packages/*` workspace libraries.
2. **Package manager and core tooling:**
   - Use **`npm`** independently inside `server/` and `client/`, committing each project's `package-lock.json`.
   - Retain TypeScript with `strict: true`, NestJS (Express adapter), Next.js (App Router), MongoDB Atlas + Mongoose, Zod validation, Jest + Supertest (`server/`), Vitest + React Testing Library (`client/`), Playwright (E2E), and ESLint + Prettier.
3. **OpenAPI-first contract synchronization:**
   - `server/` is the authoritative source for `/api/v1` HTTP contracts: it validates boundary inputs with Zod/DTOs (stripping unknown fields), returns RFC 7807 Problem Details with stable application `code` values, and emits a machine-readable OpenAPI specification (`openapi.json`).
   - `client/` generates TypeScript API types and typed request helpers directly from the `server/` OpenAPI specification (OpenAPI-first codegen) and aligns client-side form validation with the contract.
   - CI validates that the exported OpenAPI spec and generated `client/` types match the current `server/` API.
4. **Separate Vercel deployments:**
   - `server/` and `client/` deploy as two separate Vercel projects (preview and production), each configured with its respective root directory (`server` and `client`) and subject to the serverless constraints in [ADR-0009](ADR-0009-vercel-and-atlas-deployment.md).

## Alternatives considered
- **`pnpm` workspace monorepo ([ADR-0002](ADR-0002-technology-stack.md)):** Superseded by project-owner decision to keep server and client completely decoupled without monorepo workspace tooling.
- **Two separate Git repositories:** Rejected in favor of independent `server/` and `client/` directories in one repository so Phase 0/1 docs, OpenAPI codegen sync, and E2E verification stay coordinated.
- **Published npm contracts package or manually duplicated types:** Rejected to avoid registry publishing overhead and manual contract drift.

## Consequences
- `server/` and `client/` have independent dependency trees, lockfiles, build pipelines, and Vercel project settings.
- Shared TypeScript, ESLint, and Prettier configurations are maintained per project rather than inherited from `packages/config`.
- Any API contract change in `server/` must regenerate the OpenAPI spec and `client/` generated types in the same change.

## Open dependencies / follow-ups
- Phase 1: initialize `server/` and `client/` independently with `npm`, set up OpenAPI spec export in `server/`, configure OpenAPI TypeScript codegen in `client/`, and add CI contract-sync verification.
