# REST API Design — Railway Ticket Booking System (v1)

> **Status:** Proposed for review · **Role:** Backend Architecture · **Last updated:** 2026-12-12
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [SRS (01-requirements.md)](01-requirements.md) · [Business Logic (02-business-logic.md)](02-business-logic.md) · [Architecture (03-architecture.md)](03-architecture.md) · [Database Design (04-database-design.md)](04-database-design.md) · [Engineering Standards](engineering/standards.md) · [OpenAPI 3.1 Spec](openapi.yaml)

> **Non-invention notice:** Per [AGENTS.md](../AGENTS.md#6-business-rule-non-invention-policy), unresolved business policies remain explicitly tagged `TODO(Q-xxx)` in both this document and [openapi.yaml](openapi.yaml). No payment endpoints, gateway callbacks, refund fields, or card-data schemas exist in v1 ([ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md)).

---

## 1. Architectural Alignment & API Principles

1. **Contract-first (`ADR-0005`, `ADR-0012`):** `server/` (NestJS on Express) is the authoritative contract producer under `/api/v1` and emits [openapi.yaml](openapi.yaml) (OpenAPI `3.1.0`). `client/` (Next.js App Router) generates TypeScript types and typed fetchers from this specification.
2. **Authentication split (`ADR-0013`):**
   - **Better Auth (`/api/auth/*`):** Mounted inside `server/` using `@better-auth/mongo-adapter` and Argon2id password hashing. Manages registration, login, logout, `httpOnly` session cookies (`session_token`) backed by MongoDB `sessions`, `session.cookieCache` (`strategy: "jwt"`), and Better Auth `jwt` (`/api/auth/token`, `/api/auth/.well-known/jwks.json`), `admin`, and `twoFactor` plugins. `client/` consumes these via `better-auth/client`.
   - **Domain API (`/api/v1/*`):** NestJS controllers documented in [openapi.yaml](openapi.yaml). Non-public endpoints require a valid Better Auth session cookie (`cookieAuth`) or a verified `Authorization: Bearer <jwt>` (`bearerAuth`).
3. **Layering (`AGENTS.md` §5.2):** Controllers perform only HTTP mapping, boundary Zod validation (stripping unknown fields), and RFC 7807 error translation. Authorization (RBAC, IDOR ownership, and `operatorId` scoping via `operator_memberships`) and MongoDB transactions live in application services.
4. **Money, time, and identifiers (`ADR-0011`):**
   - Monetary values use integer **poisha** (`integer >= 0`, explicit `currency: "BDT"`). Never floating point.
   - Instants use **UTC** ISO 8601 (`date-time`); local schedule dates use `YYYY-MM-DD` in `Asia/Dhaka` (`UTC+6`, no DST).
   - Internal resource IDs are **UUIDv7** strings (`format: uuid`). Public booking references (`reference`) are separate, non-sequential strings (`TODO(Q-006)`).
5. **No PII in URLs:** Never pass email, phone, NID, or passenger names in path or query parameters.
6. **Idempotency & concurrency:** `POST /api/v1/bookings`, `POST /api/v1/bookings/{bookingId}/cancel`, and conditional `POST /api/v1/bookings/{bookingId}/confirm` require an `Idempotency-Key` header scoped by `(actorId, operation, key)` with SHA-256 request payload hashing. Concurrent seat conflicts return `409 Conflict`.

---

## 2. Authentication, Security & Authorization Model

### 2.1 Security schemes

| Scheme | Mechanism | Usage |
|---|---|---|
| `cookieAuth` | Better Auth signed `httpOnly`, `Secure`, `SameSite` cookie (`better-auth.session_token` / `__Secure-better-auth.session_token`) | Primary browser authentication across `client/` and `server/` (via `/api/*` rewrite or `crossSubDomainCookies`, `ADR-0013`). |
| `bearerAuth` | `Authorization: Bearer <jwt>` issued by Better Auth `jwt` plugin (`/api/auth/token`) and verified via `/api/auth/.well-known/jwks.json` | Next.js Server Components, SSR-to-API calls, or stateless Bearer verification (never stored in `localStorage` or `sessionStorage`). |
| `cronAuth` | `Authorization: Bearer <internal-job-secret>` | Internal scheduled worker endpoints (`/api/v1/internal/jobs/*`) only. |

### 2.2 Cross-origin, CORS & CSRF protections

- **Explicit allowlists:** CORS allows only configured origins (`credentials: true`, never `*`). Better Auth enforces `trustedOrigins` and `Origin`/`Referer` checks on state-changing cookie requests.
- **Same-site vs cross-origin cookies:** Prefer same-origin `/api/*` rewrite or same-site subdomains (`SameSite=Lax`). Cross-origin preview deployments require `SameSite=None; Secure; HttpOnly` over HTTPS.
- **Rate limiting:** Shared serverless-compatible store protects `/api/auth/*`, `GET /api/v1/trips`, `GET /api/v1/trips/{tripId}/seats`, `POST /api/v1/bookings`, and `POST /api/v1/bookings/{bookingId}/cancel`, returning `429 Too Many Requests` with `Retry-After`.

### 2.3 Provisional Role & Scope Enforcement Matrix

> Final permissions are pending `TODO(Q-012)`. Service-layer checks **always** derive `operatorId` for `operator` users from `operator_memberships` and ignore client-supplied `operatorId`.

| Area | Public | `passenger` | `operator` | `admin` |
|---|---|---|---|---|
| Health (`/health/live`, `/health/ready`) | Allow | Allow | Allow | Allow |
| Better Auth (`/api/auth/*`) | Sign-up / sign-in / JWKS | Session / sign-out / token / MFA | Session / sign-out / token / MFA (`Q-018`) | Session / sign-out / token / MFA (`Q-018`) |
| Own account & profile (`/users/me`, `/passengers/me`) | `401` | Own (`userId`) | Own (`userId`) | Own (`userId`) |
| Public stations, trip search, trip detail, seat map | Allow (zero PII) | Allow | Allow | Allow |
| Create booking (`POST /bookings`) | `401` | Own (`userId`) | `TODO(Q-012)` (on-behalf) | `TODO(Q-012)` |
| List / view bookings (`GET /bookings`, `/bookings/{id}`) | `401` | Own (`userId`) | Own `operatorId` | Global (filterable) |
| Cancel booking (`POST /bookings/{id}/cancel`) | `401` | Own (`userId`, `Q-001`) | Own `operatorId` (`Q-001`, `Q-012`) | Global (`Q-001`, `Q-012`) |
| Staff schedules & catalog CRUD + `/archive` | `401` | `403` | Own `operatorId` | Global (`operatorId` required on writes) |
| Operational report (`GET /reports/bookings-summary`) | `401` | `403` | Own `operatorId` (`Q-010`) | Global (`Q-010`) |
| Operators, memberships, users (`/admin/*`) | `401` | `403` | `403` | Allow (audited) |
| Audit events (`GET /admin/audit-events`) | `401` | `403` | `TBD (Q-012)` | Allow |
| Internal jobs (`/internal/jobs/*`) | Deny | Deny | Deny | Deny (`cronAuth` only) |

---

## 3. Standard Conventions: Pagination, Filtering, Validation & Errors

### 3.1 Pagination, Filtering & Sorting

- **Bounded page sizes:** Every list endpoint enforces `limit` (`default: 20`, `min: 1`, `max: 100`).
- **Cursor pagination:** List endpoints accept `cursor` (opaque base64url string, max 512 chars) and `limit`, returning:
  ```json
  { "data": [], "meta": { "limit": 20, "nextCursor": null, "hasMore": false } }
  ```
- **Allowlists & NoSQL injection protection:** Only explicitly declared query parameters and `sort` enums are accepted. Unexpected query keys or keys starting with `$` or containing `.` are rejected (`400`/`422`). Arbitrary user regexes are forbidden (`search` filters use anchored prefix matching only).

### 3.2 Request Validation

- Request bodies use strict boundary Zod schemas (`additionalProperties: false`) that strip or reject unknown fields before application services.
- Path and query UUIDs (`stationId`, `routeId`, `trainId`, `coachId`, `seatId`, `fareId`, `calendarId`, `tripId`, `bookingId`, `operatorId`, `membershipId`, `userId`) must be valid UUIDs (`400` on syntax failure).
- `Idempotency-Key` header is mandatory on booking creation, cancellation, and hold confirmation (`16`–`128` ASCII characters).

### 3.3 RFC 7807 Problem Details & Status Codes

All error responses return `Content-Type: application/problem+json` and never include stack traces or raw MongoDB driver errors:

```json
{
  "type": "https://api.railway.example/problems/seat-conflict",
  "title": "Seat already allocated",
  "status": 409,
  "detail": "One or more selected seats are no longer available for this trip.",
  "code": "INVENTORY_SEAT_ALREADY_ALLOCATED",
  "correlationId": "019b12f0-1000-7000-8000-000000000001",
  "errors": [
    { "field": "seatIds[0]", "code": "SEAT_UNAVAILABLE", "message": "Seat is already allocated." }
  ]
}
```

| HTTP | Meaning | Canonical Application `code` Values |
|---|---|---|
| `400` | Malformed JSON, invalid UUID syntax, missing `Idempotency-Key`, `$`/`.` injection key | `REQUEST_MALFORMED`, `INVALID_ID_FORMAT`, `IDEMPOTENCY_KEY_REQUIRED`, `UNSAFE_QUERY_KEY` |
| `401` | Missing, expired, or revoked Better Auth session/JWT | `AUTH_UNAUTHENTICATED`, `AUTH_SESSION_INVALID`, `AUTH_MFA_REQUIRED` |
| `403` | Insufficient role, `operatorId` mismatch, or IDOR violation | `AUTH_FORBIDDEN`, `TENANT_SCOPE_FORBIDDEN` |
| `404` | Missing resource or hidden cross-tenant/non-owned record | `RESOURCE_NOT_FOUND` |
| `409` | `E11000` seat conflict, duplicate `(operatorId, code)`, stale `version`, idempotency conflict | `INVENTORY_SEAT_ALREADY_ALLOCATED`, `CATALOG_DUPLICATE_CODE`, `OPTIMISTIC_LOCK_CONFLICT`, `IDEMPOTENCY_PAYLOAD_MISMATCH`, `IDEMPOTENCY_IN_PROGRESS`, `BOOKING_ALREADY_CANCELLED` |
| `422` | Semantically invalid rule (invalid stops, unbookable trip, capacity exceeded, cut-off `Q-001`, archived entity) | `VALIDATION_FAILED`, `TRIP_NOT_BOOKABLE`, `INVALID_ROUTE_STOPS`, `CAPACITY_LIMIT_EXCEEDED`, `CANCELLATION_NOT_ELIGIBLE`, `REFERENCED_RECORD_IN_USE`, `LAST_ADMIN_PROTECTED` |
| `429` | Rate limit exceeded (`Retry-After` header) | `RATE_LIMIT_EXCEEDED` |
| `500` | Unexpected internal error | `INTERNAL_SERVER_ERROR` |
| `503` | MongoDB replica set unavailable or transient transaction retries exhausted | `SERVICE_UNAVAILABLE`, `DATABASE_TRANSIENT_FAILURE` |

---

## 4. Per-Endpoint API Specifications

### 4.1 Authentication (`/api/auth/*` — Better Auth in `server/`)

> Served by Better Auth mounted in `server/` (`ADR-0013`) and consumed by `client/` via `better-auth/client`. Passwords are hashed with **Argon2id**.

1. **`POST /api/auth/sign-up/email`**
   - **Auth & permissions:** Public (rate-limited). Always provisions `role: "passenger"` (client role field ignored/rejected).
   - **Request:** `{ email (string, email), password (string, policy min/max), name (string) }`.
   - **Response (`200`/`201`):** `{ token: string | null, user: { id, email, name, emailVerified, role: "passenger", createdAt, updatedAt } }` + sets `httpOnly` `session_token` cookie (unless email verification gates immediate login per `TODO(Q-018)`).
   - **Validation & errors:** Normalizes email (`trim().toLowerCase()`), enforces password policy, returns generic error / anti-enumeration handling (`400`, `422`, `429`).
2. **`POST /api/auth/sign-in/email`**
   - **Auth & permissions:** Public (rate-limited).
   - **Request:** `{ email (string, email), password (string), rememberMe? (boolean) }`.
   - **Response (`200`):** Sets signed `httpOnly`, `Secure`, `SameSite` `session_token` cookie (plus `session_data` JWT cookie cache) and returns `{ user, redirect, url? }` or `{ twoFactorRedirect: true }` if TOTP MFA is enabled (`TODO(Q-018)`).
   - **Validation & errors:** Generic invalid-credentials message on failure (`401` `AUTH_INVALID_CREDENTIALS`, `403` disabled account, `429`).
3. **`POST /api/auth/sign-out`**
   - **Auth & permissions:** Authenticated (`cookieAuth`).
   - **Request:** Empty body.
   - **Response (`200`):** `{ success: true }`; deletes active record in `sessions` and clears session cookies.
   - **Errors & status codes:** `200`, `401`.
4. **`GET /api/auth/get-session`**
   - **Auth & permissions:** Authenticated (`cookieAuth`).
   - **Request:** None (reads `httpOnly` session cookie).
   - **Response (`200`):** `{ session: { id, userId, expiresAt }, user: { id, email, name, role, emailVerified, twoFactorEnabled } }` or `null` if unauthenticated.
   - **Status codes:** `200`, `429`.
5. **`GET /api/auth/token`**
   - **Auth & permissions:** Authenticated (`cookieAuth`, Better Auth `jwt` plugin).
   - **Request:** None.
   - **Response (`200`):** `{ token: "<short-lived JWKS-signed JWT>" }`. Used by Next.js Server Components/SSR when Bearer verification is needed; never persisted in `localStorage`.
   - **Status codes:** `200`, `401`.
6. **`GET /api/auth/.well-known/jwks.json`**
   - **Auth & permissions:** Public.
   - **Response (`200`):** `{ keys: [JWK...] }` for verifying Better Auth JWT signatures.
7. **`POST /api/auth/two-factor/verify-totp`** *(conditional on `Q-018`)*
   - **Auth & permissions:** Pending 2FA login cookie (`operator` and `admin` mandatory before production unless risk accepted).
   - **Request:** `{ code (string, 6-digit TOTP), trustDevice? (boolean) }`.
   - **Response (`200`):** Completes session cookie issuance (`{ user, session }`).
   - **Errors & status codes:** `200`, `400`, `401`, `422`, `429`.
8. **Email verification & password reset (`/api/auth/verify-email`, `/api/auth/request-password-reset`, `/api/auth/reset-password`)** — Enabled once email provider (`Q-008`) and auth scope (`Q-018`) are finalized; uses `verifications` collection and revokes all active `sessions` on password reset.

---

### 4.2 Users & Passenger Profile (`/api/v1/users/me`, `/api/v1/passengers/me`)

1. **`GET /api/v1/users/me`**
   - **Auth & permissions:** `cookieAuth` or `bearerAuth` (`passenger`, `operator`, `admin`).
   - **Request:** None.
   - **Response (`200` `CurrentUserContext`):** `{ id, email, name, role, status, emailVerified, twoFactorEnabled, operatorMemberships: [{ operatorId, staffRole, status }] }`. Never returns password hashes or MFA secrets.
   - **Errors & status codes:** `200`, `401`, `404`.
2. **`GET /api/v1/passengers/me`**
   - **Auth & permissions:** `cookieAuth` or `bearerAuth` (`passenger`, `operator`, `admin` — own `userId` only).
   - **Request:** None.
   - **Response (`200` `PassengerProfile`):** `{ id, userId, fullName, phone (TODO Q-007), preferredLocale ("en" | "bn" | null, TODO Q-009), version, createdAtUtc, updatedAtUtc }`.
   - **Errors & status codes:** `200`, `401`, `404`.
3. **`PATCH /api/v1/passengers/me`**
   - **Auth & permissions:** `cookieAuth` or `bearerAuth` (own `userId` only).
   - **Request (`UpdatePassengerProfileRequest`):** `{ fullName? (1..120), phone? (nullable, TODO Q-007), preferredLocale? ("en" | "bn", TODO Q-009), version (int >= 1, required) }`.
   - **Response (`200` `PassengerProfile`):** Updated `PassengerProfile` with incremented `version`.
   - **Validation & errors:** Unknown fields rejected; stale `version` → `409` (`OPTIMISTIC_LOCK_CONFLICT`). Status codes: `200`, `400`, `401`, `409`, `422`.

---

### 4.3 Health Probes (`/api/v1/health/*`)

1. **`GET /api/v1/health/live`** — Public. Response `200`: `{ status: "ok", timestampUtc }`.
2. **`GET /api/v1/health/ready`** — Public. Checks MongoDB Atlas replica-set ping. Response `200`: `{ status: "ready", checks: { mongodb: "up" }, timestampUtc }`; `503` if degraded/unreachable.

---

### 4.4 Stations (`/api/v1/stations`)

1. **`GET /api/v1/stations`**
   - **Auth & permissions:** Public (returns `active` stations only, zero PII). Authenticated `operator`/`admin` may pass `status=archived` scoped to their operator.
   - **Pagination & filtering:** `search` (1..64 chars, prefix-anchored match on `code`/`name`, no arbitrary regex), `status` (`active | archived`), `cursor`, `limit` (1..100, default 20).
   - **Response (`200` `StationListResponse`):** `{ data: Station[], meta: PaginationMeta }`.
   - **Status codes:** `200`, `400`, `422`.
2. **`POST /api/v1/stations`**
   - **Auth & permissions:** `operator` (derived `operatorId`) or `admin` (`operatorId` required in body).
   - **Request (`CreateStationRequest`):** `{ operatorId?, code (2..16), name (2..120), nameBn? (nullable, TODO Q-009) }`. `timezone` fixed to `"Asia/Dhaka"`.
   - **Response (`201` `Station`):** Full station resource with `version: 1`, `status: "active"`.
   - **Validation & errors:** Duplicate `(operatorId, code)` → `409` (`CATALOG_DUPLICATE_CODE`). Status codes: `201`, `400`, `401`, `403`, `409`, `422`.
3. **`GET /api/v1/stations/{stationId}`**
   - **Auth & permissions:** Public for `active` stations; `operator` (own `operatorId`) or `admin` for `archived`.
   - **Request:** Path `stationId` (UUIDv7).
   - **Response (`200` `Station`):** Station record. Status codes: `200`, `400`, `404`.
4. **`PATCH /api/v1/stations/{stationId}`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Request (`UpdateStationRequest`):** `{ name? (2..120), nameBn? (nullable), version (int >= 1, required) }`.
   - **Response (`200` `Station`):** Updated station; emits `audit_events`.
   - **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (version conflict), `422`.
5. **`POST /api/v1/stations/{stationId}/archive`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Response (`200` `Station`):** Transitions `status` → `"archived"`, sets `archivedAtUtc`, emits `audit_events` (never hard-deletes).
   - **Status codes:** `200`, `400`, `401`, `403`, `404`, `409`.

---

### 4.5 Routes & Route Stops (`/api/v1/routes`)

1. **`GET /api/v1/routes`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Pagination & filtering:** `status` (`active | archived`), `cursor`, `limit` (1..100).
   - **Response (`200` `RouteListResponse`):** `{ data: Route[], meta: PaginationMeta }`. Status codes: `200`, `401`, `403`.
2. **`POST /api/v1/routes`**
   - **Auth & permissions:** `operator` (derived `operatorId`) or `admin` (`operatorId` required).
   - **Request (`CreateRouteRequest`):** `{ operatorId?, code (2..32), name (2..160), stops: RouteStopInput[] (minItems: 2) }` where each stop has `{ stationId, sequence (>= 0), arrivalOffsetMinutes?, departureOffsetMinutes?, distanceKm? (TODO Q-004/Q-005), boardingAllowed, alightingAllowed }`.
   - **Response (`201` `Route`):** Created route with `originStationId`, `destinationStationId`, ordered `stops[]`.
   - **Validation & errors:** Validates unique contiguous sequences, valid active `stationId`s within the same `operatorId`, and monotonic offsets (`422` `INVALID_ROUTE_STOPS`). Duplicate `(operatorId, code)` → `409`. Status codes: `201`, `400`, `401`, `403`, `409`, `422`.
3. **`GET /api/v1/routes/{routeId}`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Response (`200` `Route`):** Route with ordered `stops`. Status codes: `200`, `400`, `401`, `403`, `404`.
4. **`PATCH /api/v1/routes/{routeId}`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Request (`UpdateRouteRequest`):** `{ name?, stops?, version (required) }`.
   - **Response (`200` `Route`):** Updated route + `audit_events`. Does not alter past booking snapshots (`INV-008`). Status codes: `200`, `400`, `401`, `403`, `404`, `409`, `422`.
5. **`POST /api/v1/routes/{routeId}/archive`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Response (`200` `Route`):** Marks `archived`, emits `audit_events`. Status codes: `200`, `401`, `403`, `404`.

---

### 4.6 Trains, Coaches, and Seats (`/api/v1/trains`)

> Capacity (`100` seats per train in v1) is modeled as data via `configuredSeatCount` (`ADR-0010`, `TODO(Q-003)`), never hardcoded in business logic. Coach/seat classes and berth types depend on `TODO(Q-002)`.

1. **`GET /api/v1/trains`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Pagination & filtering:** `status` (`active | archived`), `cursor`, `limit`.
   - **Response (`200` `TrainListResponse`):** `{ data: Train[], meta: PaginationMeta }`. Status codes: `200`, `401`, `403`.
2. **`POST /api/v1/trains`**
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Request (`CreateTrainRequest`):** `{ operatorId?, code (1..32), name (2..120), configuredSeatCount (int >= 1) }`.
   - **Response (`201` `Train`):** Train entity (`version: 1`). Status codes: `201`, `400`, `401`, `403`, `409`, `422`.
3. **`GET /api/v1/trains/{trainId}`** — Auth: `operator` (own) / `admin`. Returns `200` `Train`; errors `401`, `403`, `404`.
4. **`PATCH /api/v1/trains/{trainId}`** — Auth: `operator` (own) / `admin`. Request: `{ name?, configuredSeatCount?, version (required) }`. Validates `configuredSeatCount` against active seats (`422` if lower than defined seats). Status codes: `200`, `400`, `401`, `403`, `404`, `409`, `422`.
5. **`POST /api/v1/trains/{trainId}/archive`** — Auth: `operator` (own) / `admin`. Archives train + writes `audit_events`. Status codes: `200`, `401`, `403`, `404`.
6. **`GET /api/v1/trains/{trainId}/coaches`** — Auth: `operator` (own) / `admin`. Returns `200` `{ data: Coach[] }`. Status codes: `200`, `401`, `403`, `404`.
7. **`POST /api/v1/trains/{trainId}/coaches`** — Auth: `operator` (own) / `admin`. Request: `{ code (1..16), sequence (>= 1), seatClass (TODO Q-002), seatCount (>= 1) }`. Validates unique `(trainId, code)` (`409`) and sum of active coach `seatCount` ≤ train `configuredSeatCount` (`422` `CAPACITY_LIMIT_EXCEEDED`). Status codes: `201`, `400`, `401`, `403`, `409`, `422`.
8. **`PATCH /api/v1/trains/{trainId}/coaches/{coachId}`** — Auth: `operator` (own) / `admin`. Request: `{ sequence?, seatClass?, seatCount? }`. Status codes: `200`, `400`, `401`, `403`, `404`, `422`.
9. **`POST /api/v1/trains/{trainId}/coaches/{coachId}/archive`** — Auth: `operator` (own) / `admin`. Status codes: `200`, `401`, `403`, `404`.
10. **`GET /api/v1/trains/{trainId}/seats`** — Auth: `operator` (own) / `admin`. Query: `coachId?` (UUID), `cursor`, `limit` (1..100). Response `200`: `SeatListResponse`. Status codes: `200`, `401`, `403`, `404`.
11. **`POST /api/v1/trains/{trainId}/seats`** — Auth: `operator` (own) / `admin`. Request: `{ coachId (UUID), seats: [{ seatNumber (1..16), berthType (TODO Q-002) }] (1..100) }`. Validates unique `(coachId, seatNumber)` (`409`) and coach/train capacity bounds (`422`). Status codes: `201`, `400`, `401`, `403`, `409`, `422`.
12. **`PATCH /api/v1/trains/{trainId}/seats/{seatId}`** — Auth: `operator` (own) / `admin`. Request: `{ seatNumber?, berthType? }`. Status codes: `200`, `401`, `403`, `404`, `422`.
13. **`POST /api/v1/trains/{trainId}/seats/{seatId}/archive`** — Auth: `operator` (own) / `admin`. Status codes: `200`, `401`, `403`, `404`.

---

### 4.7 Fares (`/api/v1/fares` — `TODO(Q-004)`)

1. **`GET /api/v1/fares`** — Auth: `operator` (own `operatorId`) / `admin`. Query: `routeId?`, `status?`, `cursor`, `limit`. Response `200`: `FareListResponse`. Status codes: `200`, `401`, `403`.
2. **`POST /api/v1/fares`** — Auth: `operator` (own) / `admin`. Request: `{ operatorId?, routeId, fromStopSequence?, toStopSequence?, seatClass, baseAmountPoisha (integer >= 0), currency: "BDT", effectiveFromUtc, effectiveToUtc? }`. Response `201`: `Fare`. Status codes: `201`, `400`, `401`, `403`, `422`.
3. **`GET /api/v1/fares/{fareId}`** — Auth: `operator` (own) / `admin`. Response `200`: `Fare`. Status codes: `200`, `401`, `403`, `404`.
4. **`PATCH /api/v1/fares/{fareId}`** — Auth: `operator` (own) / `admin`. Request: `{ baseAmountPoisha?, effectiveToUtc?, version (required) }`. Response `200`: `Fare`. Status codes: `200`, `401`, `403`, `404`, `409`, `422`.
5. **`POST /api/v1/fares/{fareId}/archive`** — Auth: `operator` (own) / `admin`. Response `200`: `Fare`. Status codes: `200`, `401`, `403`, `404`.

---

### 4.8 Schedules, Service Calendars, Trips & Advisory Seat Maps

1. **`GET /api/v1/service-calendars`** — Auth: `operator` (own) / `admin`. Query: `routeId?`, `cursor`, `limit`. Response `200`: `ServiceCalendarListResponse`. Status codes: `200`, `401`, `403`.
2. **`POST /api/v1/service-calendars`** — Auth: `operator` (own) / `admin`. Request: `{ operatorId?, routeId, trainId, departureTimeDhaka ("HH:mm"), daysOfWeek (int[] 0..6, TODO Q-005), validFromDhaka, validToDhaka }`. Response `201`: `ServiceCalendar`. Status codes: `201`, `400`, `401`, `403`, `422`.
3. **`GET /api/v1/service-calendars/{calendarId}`** — Auth: `operator` (own) / `admin`. Response `200`: `ServiceCalendar`. Status codes: `200`, `401`, `403`, `404`.
4. **`PATCH /api/v1/service-calendars/{calendarId}`** — Auth: `operator` (own) / `admin`. Request: `{ departureTimeDhaka?, daysOfWeek?, validToDhaka? }`. Status codes: `200`, `401`, `403`, `404`, `422`.
5. **`POST /api/v1/service-calendars/{calendarId}/archive`** — Auth: `operator` (own) / `admin`. Status codes: `200`, `401`, `403`, `404`.
6. **`GET /api/v1/trips`** *(Public Journey Search)*
   - **Auth & permissions:** Public (rate-limited). Returns `bookable` trips only, zero PII.
   - **Pagination & filtering:** Required query params: `originStationId` (UUID), `destinationStationId` (UUID), `serviceDateDhaka` (`YYYY-MM-DD`). Optional: `sort` (`departureAtUtc:asc | departureAtUtc:desc`), `cursor`, `limit` (1..100).
   - **Response (`200` `TripSearchListResponse`):** `{ data: TripSearchResult[], meta: PaginationMeta }`. Each item includes `advisoryAvailableSeats` and `startingFarePoisha` (`null` until `Q-004` resolved).
   - **Validation & errors:** Same origin/destination or invalid `serviceDateDhaka` → `422`. Status codes: `200`, `400`, `422`, `429`.
7. **`GET /api/v1/staff/trips`** *(Staff Schedule Management List)*
   - **Auth & permissions:** `operator` (own `operatorId`) or `admin`.
   - **Pagination & filtering:** Optional `serviceDateDhaka`, `routeId`, `status` (`draft | bookable | closed | completed | cancelled | archived`), `operatorId` (admin only), `sort` (`departureAtUtc:asc | departureAtUtc:desc`), `cursor`, `limit`. Backed by index `{ operatorId: 1, serviceDateDhaka: 1, routeId: 1 }`.
   - **Response (`200` `TripDetailListResponse`):** `{ data: TripDetail[], meta: PaginationMeta }`. Status codes: `200`, `401`, `403`, `422`.
8. **`POST /api/v1/trips`** — Auth: `operator` (own) / `admin`. Request: `{ operatorId?, routeId, trainId, calendarId?, serviceDateDhaka, departureTimeDhaka }`. Computes UTC `departureAtUtc` and embedded `stops[]` snapshot in `draft` status. Response `201`: `TripDetail`. Status codes: `201`, `400`, `401`, `403`, `422`.
9. **`GET /api/v1/trips/{tripId}`** — Public for non-draft/non-archived trips; `operator` (own) / `admin` for all statuses. Response `200`: `TripDetail`. Status codes: `200`, `400`, `404`.
10. **`PATCH /api/v1/trips/{tripId}`** — Auth: `operator` (own) / `admin`. Request: `{ departureTimeDhaka?, status? ("draft" | "closed" | "completed"), version (required) }`. Status codes: `200`, `400`, `401`, `403`, `404`, `409`, `422`.
11. **`POST /api/v1/trips/{tripId}/publish`** — Auth: `operator` (own) / `admin`. Validates active route/train, capacity (`100` in v1 modeled as data), and seat definitions, transitioning `draft` → `bookable` + writing `audit_events`. Status codes: `200`, `401`, `403`, `404`, `422`.
12. **`POST /api/v1/trips/{tripId}/cancel`** — Auth: `operator` (own) / `admin`. Request: `{ reason? }`. Disruption impact on existing bookings governed by `TODO(Q-019)`. Status codes: `200`, `401`, `403`, `404`, `422`.
13. **`POST /api/v1/trips/{tripId}/archive`** — Auth: `operator` (own) / `admin`. Status codes: `200`, `401`, `403`, `404`.
14. **`GET /api/v1/trips/{tripId}/seats`** *(Advisory Seat Map)*
    - **Auth & permissions:** Public (rate-limited). Zero passenger PII.
    - **Query:** `fromStopSequence?` (`>= 0`), `toStopSequence?` (`>= 1`) (`TODO(Q-005)` segment vs whole-trip overlap calculation).
    - **Response (`200` `TripSeatMap`):** `{ tripId, capacity, advisoryTimestampUtc, coaches: [{ coachId, code, sequence, seatClass, seats: [{ seatId, seatNumber, berthType, isAvailable }] }] }`.
    - **Validation & errors:** `fromStopSequence >= toStopSequence` → `422`. Status codes: `200`, `400`, `404`, `422`, `429`.

---

### 4.9 Bookings & Cancellations (`/api/v1/bookings`)

1. **`POST /api/v1/bookings`**
   - **Auth & permissions:** `cookieAuth` or `bearerAuth` (`passenger` own; `operator`/`admin` on-behalf `TODO(Q-012)`). Rate-limited.
   - **Request (`CreateBookingRequest`):**
     - **Header:** `Idempotency-Key` (required, 16–128 chars).
     - **Body:** `{ tripId, fromStopSequence, toStopSequence, seatIds (UUID[], min 1, max TODO Q-002), passengers: [{ seatId, fullName, identityFields (TODO Q-007) }] }`.
   - **Transactional behavior:** Single MongoDB ACID transaction checks idempotency `(actorId, "create_booking", key)`, revalidates trip bookability & stop sequences, inserts `seat_allocations` (`status: "active"`, or `"held"` if `Q-011` approved) guarded by multikey partial unique index `{ tripId: 1, seatId: 1, legIndexes: 1 }`, snapshots trip/route/fare into `bookings` (`paymentRequired: false`), writes `booking_passengers`, `audit_events`, `notification_outbox`, and `idempotency_keys`.
   - **Response (`201` `BookingDetail`):** Complete booking with unique `reference` (`TODO(Q-006)`), `totalPoisha` (`TODO(Q-004)`), `currency: "BDT"`, `paymentRequired: false`, `snapshot`, and `passengers[]`.
   - **Status codes:** `201`, `400`, `401`, `403`, `404`, `409` (`INVENTORY_SEAT_ALREADY_ALLOCATED` or `IDEMPOTENCY_PAYLOAD_MISMATCH`), `422` (`TRIP_NOT_BOOKABLE` / validation), `429`, `503`.
2. **`GET /api/v1/bookings`**
   - **Auth & permissions:** `passenger` (strictly `userId === actor.id`), `operator` (strictly `operatorId === actor.operatorId`), `admin` (global).
   - **Pagination & filtering:** `status` (`held | confirmed | cancelled | expired`), `tripId` (UUID), `reference` (4..32 chars, `TODO(Q-006)`), `sort` (`createdAtUtc:desc | createdAtUtc:asc`), `cursor`, `limit`.
   - **Response (`200` `BookingListResponse`):** `{ data: BookingSummary[], meta: PaginationMeta }`. Status codes: `200`, `400`, `401`, `403`.
3. **`GET /api/v1/bookings/{bookingId}`**
   - **Auth & permissions:** IDOR/tenant-scoped (`passenger` own, `operator` own `operatorId`, `admin` global; non-owned returns `404` or `403`).
   - **Response (`200` `BookingDetail`):** Snapshotted booking + passengers. Status codes: `200`, `400`, `401`, `403`, `404`.
4. **`POST /api/v1/bookings/{bookingId}/cancel`**
   - **Auth & permissions:** `passenger` (own), `operator` (own `operatorId`, `TODO(Q-012)`), `admin` (`TODO(Q-012)`). Rate-limited.
   - **Request:** Header `Idempotency-Key` (required); Body (optional) `{ reason? (max 500), seatIds? (UUID[], only if partial cancellation approved under TODO Q-001) }`.
   - **Transactional behavior:** Validates cancellation policy/cut-off (`TODO(Q-001)`), transitions booking → `cancelled`, releases active `seat_allocations` → `released`, inserts `audit_events`, `notification_outbox`, and `idempotency_keys` in one transaction.
   - **Response (`200` `BookingCancelResponse`):** `{ bookingId, reference, status: "cancelled", cancelledAtUtc, refundIssued: false, noRefundNotice, releasedSeatIds }`.
   - **Status codes:** `200`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `503`.
5. **`POST /api/v1/bookings/{bookingId}/confirm`** *(conditional on `Q-011`)*
   - **Auth & permissions:** `passenger` (own) or staff per `TODO(Q-011, Q-012)`. Header `Idempotency-Key` required.
   - **Response (`200` `BookingDetail`):** Transitions `held` → `confirmed` if `nowUtc < expiresAtUtc`. Status codes: `200`, `400`, `401`, `403`, `404`, `409`, `422`.

---

### 4.10 Reporting (`/api/v1/reports/*`)

1. **`GET /api/v1/reports/bookings-summary`**
   - **Auth & permissions:** `operator` (forced to own `operatorId`) or `admin` (global or `operatorId` filter).
   - **Pagination & filtering:** Required `fromDateDhaka`, `toDateDhaka` (bounded max date span to protect DB performance, `NFR-010`/`NFR-016`), optional `operatorId` (admin only), `cursor`, `limit`.
   - **Response (`200` `BookingsSummaryReportResponse`):** `{ fromDateDhaka, toDateDhaka, totalBookings, confirmedBookings, cancelledBookings, occupancyRate (TODO Q-010), meta: PaginationMeta }`.
   - **Status codes:** `200`, `400`, `401`, `403`, `422`.

---

### 4.11 Administration & Audit (`/api/v1/admin/*`)

1. **`GET /api/v1/admin/operators`** — `admin` only. Cursor-paginated list (`OperatorListResponse`). Status: `200`, `401`, `403`.
2. **`POST /api/v1/admin/operators`** — `admin` only. Request: `{ code (2..32), name (2..160) }`. Writes `audit_events`. Status: `201`, `400`, `401`, `403`, `409`.
3. **`GET /api/v1/admin/operators/{operatorId}`** — `admin` only. Status: `200`, `401`, `403`, `404`.
4. **`PATCH /api/v1/admin/operators/{operatorId}`** — `admin` only. Request: `{ name?, version (required) }`. Writes `audit_events`. Status: `200`, `401`, `403`, `404`, `409`.
5. **`POST /api/v1/admin/operators/{operatorId}/archive`** — `admin` only. Archives operator + `audit_events`. Status: `200`, `401`, `403`, `404`.
6. **`GET /api/v1/admin/operators/{operatorId}/memberships`** — `admin` only. Paginated `OperatorMembershipListResponse`. Status: `200`, `401`, `403`, `404`.
7. **`POST /api/v1/admin/operators/{operatorId}/memberships`** — `admin` only. Request: `{ userId, staffRole (TODO Q-012) }`. Unique `(operatorId, userId)` (`409`). Writes `audit_events`. Status: `201`, `400`, `401`, `403`, `404`, `409`.
8. **`POST /api/v1/admin/operators/{operatorId}/memberships/{membershipId}/revoke`** — `admin` only. Sets `status: "revoked"`, revokes affected user sessions, writes `audit_events`. Status: `200`, `401`, `403`, `404`.
9. **`GET /api/v1/admin/users`** — `admin` only. Filterable by `role`, `status`; cursor-paginated `UserListResponse` (zero password hashes or MFA secrets). Status: `200`, `401`, `403`.
10. **`GET /api/v1/admin/users/{userId}`** — `admin` only. Returns `UserSummary`. Status: `200`, `401`, `403`, `404`.
11. **`PATCH /api/v1/admin/users/{userId}/role`** — `admin` only. Request: `{ role ("passenger" | "operator" | "admin") }`. Syncs Better Auth `admin` plugin, enforces last-admin protection (`422` `LAST_ADMIN_PROTECTED`, `TODO(Q-012)`), revokes active Better Auth `sessions`, writes `audit_events`. Status: `200`, `400`, `401`, `403`, `404`, `422`.
12. **`POST /api/v1/admin/users/{userId}/disable`** — `admin` only. Disables account, revokes active Better Auth `sessions`, writes `audit_events`. Status: `200`, `401`, `403`, `404`, `422`.
13. **`GET /api/v1/admin/audit-events`** — `admin` only (`operator` read access `TBD (Q-012)`). Query: `entityType?`, `entityId?`, `actorId?`, `operatorId?`, `fromUtc?`, `toUtc?`, `cursor`, `limit`. `maxTimeMS`-bounded query over append-only `audit_events`. Status: `200`, `400`, `401`, `403`.

---

### 4.12 Internal Scheduled Jobs (`/api/v1/internal/jobs/*`)

1. **`POST /api/v1/internal/jobs/notifications/dispatch`** — `cronAuth` only. Atomically claims pending `notification_outbox` records (`findOneAndUpdate`) and dispatches via approved provider (`TODO(Q-008)`). Returns `200` `JobRunResult`; `401`/`403` on bad job secret.
2. **`POST /api/v1/internal/jobs/holds/expire`** — `cronAuth` only (**conditional on `TODO(Q-011)`**). Expires overdue `held` bookings and releases `seat_allocations` atomically. Returns `200` `JobRunResult`.

---

## 5. Payments & Refunds (Explicit V1 Scope Exclusion)

Per [ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md), [AGENTS.md](../AGENTS.md#3-product-baseline), and [04-database-design.md](04-database-design.md#45-booking--payment-consistency-v1-no-payment-model):

- **No `/payments`, `/checkout`, `/webhooks/payment`, or `/refunds` endpoints exist in `/api/v1`.**
- **No card, wallet, bank, or gateway fields** may be added to any request or response schema in v1 (`AGENTS.md` §10).
- **Booking behavior:** `POST /api/v1/bookings` confirms bookings directly without payment (`paymentRequired: false`) while preserving `totalPoisha` (`integer`, `currency: "BDT"`) once fare rules (`Q-004`) are defined.
- **Cancellation behavior:** `POST /api/v1/bookings/{bookingId}/cancel` releases seats only and explicitly returns `refundIssued: false` with a mandatory `noRefundNotice`.
- **Future v2 extension point:** Online payments will be introduced via a future ADR and dedicated `payments` module linking to `bookingId` without breaking v1 booking snapshots.

---

## 6. Consistency Verification (Database & Business Rules)

| Verification Area | Alignment Details | Reference |
|---|---|---|
| **Double-booking prevention** | `POST /api/v1/bookings` maps MongoDB `E11000` on `{ tripId, seatId, legIndexes }` (`status in ["held", "active"]`) to HTTP `409 Conflict` (`INVENTORY_SEAT_ALREADY_ALLOCATED`) and treats search/seat-map counts as advisory only. | [04-database-design.md](04-database-design.md#42-seat-inventory-per-journey--route-segment-seat_allocations), `ADR-0004` |
| **Whole-trip vs segment compatibility** | `fromStopSequence` / `toStopSequence` are explicit on seat-map and booking contracts so either whole-trip (`legIndexes: [0]`) or segment-based (`legIndexes: [from..to-1]`) works cleanly once `Q-005` is resolved. | [04-database-design.md](04-database-design.md#42-seat-inventory-per-journey--route-segment-seat_allocations) |
| **Index-backed queries** | Public trip search maps to `{ status, serviceDateDhaka, stopStationIds }`; staff trip list maps to `{ operatorId, serviceDateDhaka, routeId }`; bookings/audit/outbox queries match indexed fields with `limit <= 100`. | [04-database-design.md](04-database-design.md#5-complete-index-catalog--query-patterns) |
| **Better Auth collections** | `identity` owns `users`, `sessions`, `accounts`, `verifications`, `jwks`, `two_factors` via `@better-auth/mongo-adapter`; admin role/disable routes revoke `sessions` and emit `audit_events`. | [04-database-design.md](04-database-design.md#31-identity--operators--passengers), `ADR-0013` |
| **Money, time, and IDs** | Integer `poisha` (`BDT`), UTC ISO 8601 instants, `Asia/Dhaka` `YYYY-MM-DD` schedule dates, UUIDv7 internal IDs, and separate non-sequential `reference` (`Q-006`). | `ADR-0011` |
| **Operator isolation & archival** | Staff queries derive `operatorId` from `operator_memberships`; referenced catalog records use `/archive` rather than hard deletion. | `ADR-0006`, `AGENTS.md` §5.5 & §5.9 |

---

## 7. Unresolved Business Rules Requiring Product Owner Decision (`TODO(Q-xxx)`)

Before finalizing validation schemas and implementing affected endpoints in Phase 1+, the project owner must confirm:

1. **Cancellation policy (`Q-001`):** Cut-off window before departure, whether partial-seat cancellation (`seatIds[]` on `/bookings/{id}/cancel`) is allowed, staff override rules, and no-show handling.
2. **Seat/coach layout & booking limits (`Q-002`, `Q-003`):** Coach count, seat classes, berth types, numbering format, max seats per booking, and whether "100 seats per train" applies per scheduled departure (`A-001`), physical train, or schedule template.
3. **Fare & receipt rules (`Q-004`, `Q-014`):** Fare dimensions (route vs segment vs class vs passenger category), discounts, VAT/taxes, integer rounding, and whether receipts/invoices are needed without online payments.
4. **Schedules & segment inventory (`Q-005`, `Q-019`):** Whole-trip vs intermediate segment booking (`A → B` and `B → C` on one seat), service calendar recurrence rules, and what happens to confirmed bookings if staff cancels a trip (`Q-019`).
5. **Booking reference & passenger fields (`Q-006`, `Q-007`):** Exact PNR format/length/charset, ticket content, and mandatory passenger identity fields (`phone`, age/DOB, gender, NID/passport).
6. **Notifications, language & holds (`Q-008`, `Q-009`, `Q-011`, `Q-016`):** Email/SMS channels and provider, required UI/template languages (Bengali/English), whether temporary `held` bookings + expiry timers exist, and polling vs request-time revalidation expectations.
7. **Permissions, auth & retention (`Q-010`, `Q-012`, `Q-013`, `Q-018`):** Reporting KPIs/exports, final `operator`/`admin` permission matrix (on-behalf booking, staff audit access, last-admin rule), retention/TTL rules for `idempotency_keys` and `audit_events`, and mandatory email verification / password reset / privileged MFA scope for v1 launch.
