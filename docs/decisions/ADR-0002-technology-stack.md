# ADR-0002: Core technology stack and tooling

> **Status:** Superseded by [ADR-0012](ADR-0012-separate-client-server-and-openapi-contracts.md) · **Date:** 2026-12-11 · **Owner:** Architecture / Engineering

## Context
A small team needs one coherent, type-safe stack across backend, frontend, shared contracts, and automated testing that supports strict modular boundaries and serverless deployment on Vercel with MongoDB Atlas.

## Decision
Adopt the following stack and tooling (from [AGENTS.md](../../AGENTS.md#4-technology-stack-and-tooling)):

- **Language:** TypeScript with `strict: true` across all apps and packages.
- **API:** NestJS using the Express HTTP adapter.
- **Web:** Next.js with React (App Router).
- **Database & ODM:** MongoDB Atlas with Mongoose (explicit schema and index management).
- **Validation & contracts:** Shared Zod schemas and OpenAPI over REST.
- **Monorepo:** `pnpm` workspaces (`apps/api`, `apps/web`, `packages/contracts`, `packages/config`).
- **Testing & quality:** Jest + Supertest (API), Vitest + React Testing Library (web), Playwright (E2E), ESLint + Prettier.

## Alternatives considered
- **Standalone Express/Fastify without NestJS:** Less built-in structure for modular DI and OpenAPI integration.
- **Prisma/PostgreSQL:** Project owner selected MongoDB Atlas; Mongoose aligns directly with MongoDB documents, partial unique indexes, and sessions.
- **Separate languages for API and web:** Increases context switching and prevents sharing Zod validation schemas.

## Consequences
- Shared TypeScript types and Zod schemas eliminate client/server contract drift.
- Contributors must keep NestJS/Mongoose imports out of `domain/` layers ([standards.md](../engineering/standards.md)).
- Switching any core framework, ODM, validation library, or test runner requires a superseding ADR.

## Open dependencies / follow-ups
- Phase 1: initialize `pnpm` workspace, shared TS/ESLint/Prettier config, and CI checks.
