# Engineering Standards

> **Status:** Accepted for Phase 1 planning · **Owner:** Engineering · **Last updated:** 2026-12-12

These standards keep the codebase consistent, reviewable, and safe. They apply to every application and package unless an approved ADR says otherwise.

Related documents:

- [AGENTS.md](../../AGENTS.md)
- [System Overview](../architecture/system-overview.md)
- [Data and Consistency](../architecture/data-and-consistency.md)
- [Security Requirements](security.md)
- [Testing Strategy](testing.md)

---

## 1. Language and type safety

- TypeScript everywhere: API, web, shared packages, scripts.
- `strict: true` and no implicit `any`.
- Enable `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` where practical for the package.
- Prefer `unknown` at boundaries and narrow explicitly.
- Avoid type assertions (`as`) unless the runtime shape is validated immediately or the assertion is provably safe.
- No non-null assertions unless the invariant is established in the immediately preceding lines.
- No floating-point arithmetic for money.
- Prefer `readonly` and immutable data for domain values.
- Do not disable lint or type rules inline without a comment explaining why and a linked issue/ADR.

---

## 2. Repository and module structure

### 2.1 Project layout (separate client and server, no monorepo)

```text
server/                 Independent NestJS API project (npm, Better Auth, OpenAPI)
  src/modules/...
client/                 Independent Next.js web app (npm, generated OpenAPI types)
```

### 2.2 API module layout

```text
modules/<module>/
  api/                  Controllers, request/response mapping, transport guards
  application/          Use cases, orchestration, transaction coordination
  domain/               Entities, value objects, policies, ports, domain errors
  infrastructure/       Mongoose schemas, repositories, external adapters
  <module>.module.ts    NestJS module wiring
```

### 2.3 Dependency direction

```text
api → application → domain
                 ↑
          infrastructure implements ports
```

- `domain/` must not import NestJS, Mongoose, Express, HTTP, or database types.
- `application/` may depend on domain ports and primitives.
- `infrastructure/` implements ports and may depend on Mongoose.
- `api/` maps HTTP to application calls; no business logic.
- Persistence documents must not leak into the API or domain. Use explicit mappers.

### 2.4 Module boundaries

- One module owns each collection.
- No direct access to another module's collection, schema, or repository.
- Cross-module calls go through an exported application service or an explicit port.
- No circular dependencies.
- Cross-module transactions are coordinated by an application service; the owning module exposes the operation.

---

## 3. Naming and file conventions

| Element | Convention | Example |
|---|---|---|
| Classes, types, interfaces | `PascalCase` | `BookingService`, `Money` |
| Variables, functions | `camelCase` | `totalPoisha`, `cancelBooking` |
| Constants | `UPPER_SNAKE_CASE` | `MAX_PAGE_SIZE` |
| Files | `kebab-case` | `booking.service.ts` |
| NestJS controllers | `<name>.controller.ts` | `booking.controller.ts` |
| NestJS services | `<name>.service.ts` | `booking.service.ts` |
| Repositories | `<name>.repository.ts` | `booking.repository.ts` |
| Mongoose schemas | `<name>.schema.ts` | `booking.schema.ts` |
| Unit/integration tests | `<name>.spec.ts` | `booking.service.spec.ts` |
| API e2e tests | `<name>.e2e-spec.ts` | `booking.e2e-spec.ts` |
| React components | `PascalCase` file and component | `SeatMap.tsx` |
| Hooks | `use` prefix | `useSeatSelection.ts` |

- Prefer named exports. Use default exports only where Next.js requires them.
- Boolean names read as predicates: `isAvailable`, `hasActiveAllocation`.
- Avoid abbreviations except established domain terms (`pnr`, `bdt`).
- Use domain language from the [glossary](../product/glossary.md).

---

## 4. Functions and classes

- Keep functions focused on one reason to change.
- Prefer pure functions for calculations and policy.
- Pass dependencies explicitly; avoid hidden singletons.
- Do not use anemic domain models where the domain has real invariants.
- Avoid deep inheritance. Prefer composition and small interfaces.
- Do not create a class for a single trivial operation.
- Keep constructors free of I/O.
- Validate invariants at construction where feasible.
- Throw typed errors, not strings.

---

## 5. API conventions

- Base path: `/api/v1`.
- Resources are plural nouns: `/bookings`, `/trips`, `/stations`.
- Use HTTP methods semantically; do not tunnel actions through `POST` unless an action is genuinely not a resource operation (for example, cancellation may be `POST /bookings/{id}/cancel`).
- Status codes:

| Code | Use |
|---|---|
| `200` | Successful read or update |
| `201` | Resource created |
| `204` | Successful deletion/no content |
| `400` | Malformed request |
| `401` | Missing/invalid authentication |
| `403` | Authenticated but not allowed |
| `404` | Resource not found or not visible to the caller |
| `409` | Conflict (duplicate allocation, idempotency mismatch) |
| `422` | Semantically invalid input |
| `429` | Rate limited |
| `500` | Unexpected server error |
| `503` | Temporary unavailability / retryable failure |

- Errors use RFC 7807 Problem Details plus a stable application `code`.
- Do not leak stack traces, database errors, or internal identifiers.
- Paginate every list endpoint; enforce a maximum page size.
- Use cursor pagination for large or changing collections; document any page-based exceptions.
- Filter/sort fields use allowlists.
- Require `Idempotency-Key` for booking creation and cancellation.
- No PII in URLs or query strings.
- Version breaking changes; do not silently change response shapes.
- Keep OpenAPI current; treat it as part of the pull request.

### Authentication

- Browser authentication uses Better Auth `httpOnly`, `Secure`, `SameSite` session cookies backed by MongoDB `sessions`, with Better Auth `jwt` plugin / `cookieCache` (`strategy: "jwt"`) where JWT verification is required.
- Never store session tokens or JWTs in `localStorage` or `sessionStorage`.
- CSRF/Origin protection (`trustedOrigins` and `SameSite` rules) is required for cookie-authenticated state-changing requests.
- CORS uses an explicit allowlist with `credentials: true` (never `*`).

---

## 6. Validation and contracts

- `server/` validates boundary inputs with Zod/DTOs and publishes the authoritative OpenAPI specification (`openapi.json`); `client/` generates TypeScript types and request helpers from it.
- Use Zod at system boundaries: HTTP input, environment configuration, external provider responses.
- Strip unknown fields; do not pass raw bodies to persistence.
- Validate semantic rules in the domain layer.
- Reuse generated OpenAPI types where practical; do not duplicate contract definitions manually.
- Keep API error codes stable and documented.
- Contract changes require regenerating OpenAPI and `client/` types in the same change.

---

## 7. Error handling

- Define a small set of typed domain errors: validation, not found, conflict, forbidden, unavailable.
- Map domain errors to HTTP in one place (exception filter/mapper).
- Preserve the original cause for server logs; return a safe message to clients.
- Include a correlation ID in error responses where appropriate.
- Do not use exceptions for normal control flow.
- Do not swallow errors. If recovery is intentional, log enough context to diagnose it.

---

## 8. Data access

- Repositories are the only path to persistence for a module.
- Repositories return domain objects or explicit read models, not Mongoose documents.
- Queries must be bounded and indexed.
- Never build queries from raw user objects; reject `$` keys and unexpected dotted keys.
- Use projections and avoid loading PII unnecessarily.
- Use transactions only when atomicity across documents is required.
- Do not call external services inside a transaction.
- Use optimistic concurrency for editable aggregates.
- Archive referenced records; never hard-delete them.
- Manage indexes through explicit scripts, not `autoIndex` in production.

See [Data and Consistency](../architecture/data-and-consistency.md).

---

## 9. Money, time, and identifiers

- Money: integer poisha, explicit `BDT` currency, no floats.
- Time: store UTC; convert to `Asia/Dhaka` at presentation/schedule boundaries; keep timezone context explicit.
- Identifiers: UUIDv7 stored as `_id`; public booking reference separate and non-sequential.
- Do not expose internal database identifiers in public APIs.
- Use ISO 8601 for API timestamps and `YYYY-MM-DD` for date-only values with approved semantics.

---

## 10. Logging and configuration

### Logging

- Structured JSON logs.
- Include timestamp (UTC), level, service, environment, correlation/request ID, route, status, duration.
- Never log passwords, tokens, cookies, secrets, or unnecessary PII.
- Use pseudonymous user/booking identifiers where needed for diagnosis.
- Log business outcomes (booking confirmed, conflict) without sensitive payloads.
- Do not use `console.log` in application code.

### Configuration

- One typed configuration module validates at startup.
- No `process.env` access scattered through the codebase.
- Secrets have no fallback defaults.
- Environment-specific values are explicit; do not branch on `NODE_ENV` deep in domain code.
- Document every required variable in the operations guide.

---

## 11. Frontend standards

- Next.js App Router.
- Server components by default; client components only for interactivity, browser APIs, or stateful UI.
- Never expose secrets or privileged database/API access to the browser.
- Use OpenAPI-generated types and client-side Zod schemas aligned with the `server/` OpenAPI contract for form validation.
- Handle loading, empty, error, and unauthorized states explicitly.
- All forms have labels, inline errors, and keyboard support.
- Announce asynchronous status changes to assistive technology.
- Do not implement business rules in components; call the API and render results.
- Use semantic HTML before ARIA.
- Externalize user-facing strings for future localization.
- Format money/dates with `Intl` using approved locale settings.

### Accessibility

- Target WCAG 2.1 AA unless the owner approves a different target.
- Ensure visible focus, sufficient contrast, and operable controls.
- Do not rely on color alone to convey seat status.
- Test the passenger journey with keyboard and a screen reader.

---

## 12. Documentation and comments

- Explain why, not what.
- Document public module interfaces, non-obvious invariants, and security decisions.
- Update the relevant docs in the same change.
- Record architectural changes as ADRs; do not rewrite accepted ADRs.
- Use `TODO(Q-xxx)` only for intentionally unresolved business rules.
- Remove commented-out code; use version control.

---

## 13. Dependencies and tooling

- Use `npm` independently in `server/` and `client/` and commit each project's `package-lock.json`.
- Pin Node.js to an active LTS version via the repository configuration.
- New dependencies require justification: maintenance, security, bundle/runtime impact, and license.
- Prefer platform/framework features over small utility packages.
- Do not add a second validation, ORM/ODM, test, or styling solution without an ADR.
- Run dependency and secret scans in CI.
- Remove unused dependencies.

---

## 14. Prohibited practices

- `any` as an escape hatch without justification.
- Business logic in controllers, React components, or Mongoose models.
- Direct cross-module collection access.
- Raw request bodies passed to database queries.
- Floating-point money.
- Storing tokens in browser storage.
- Logging PII, secrets, or tokens.
- Hardcoding business rules such as capacity, fares, or cancellation windows.
- Disabling tests or checks to make CI pass.
- Committing `.env` files, credentials, or production data.
- Inventing providers, APIs, or business policies.
- Using production data in development.

---

## 15. Pull-request checklist

- [ ] Scope matches the request; no unrelated refactor.
- [ ] Types are strict; no unexplained `any`.
- [ ] Module boundaries and dependency direction are respected.
- [ ] Input validation and authorization are present.
- [ ] Money, time, and identifiers follow the standards.
- [ ] Tests cover success, failure, and authorization paths.
- [ ] No secrets or PII in code, logs, or fixtures.
- [ ] Data changes include indexes/migrations and rollback notes.
- [ ] API/OpenAPI changes are documented.
- [ ] User-facing changes meet accessibility requirements.
- [ ] Docs and ADRs are updated.
- [ ] CI is green.
