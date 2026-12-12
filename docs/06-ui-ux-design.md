# UI/UX & Client Application Design — Railway Ticket Booking System (v1)

> **Status:** Proposed for review · **Role:** Senior UI/UX Designer · **Last updated:** 2026-12-12
>
> **Authoritative references:** [AGENTS.md](../AGENTS.md) · [SRS (01-requirements.md)](01-requirements.md) · [Business Logic (02-business-logic.md)](02-business-logic.md) · [Architecture (03-architecture.md)](03-architecture.md) · [API Design (05-api-design.md)](05-api-design.md) · [OpenAPI 3.1 Spec](openapi.yaml) · [Engineering Standards](engineering/standards.md)

> **Non-invention & scope notice:** Per [AGENTS.md](../AGENTS.md#6-business-rule-non-invention-policy), unresolved business and UX rules are marked `TODO(Q-xxx)` rather than guessed. Per [ADR-0001](decisions/ADR-0001-v1-scope-and-no-payments.md), **v1 includes zero payment screens, card inputs, checkout gateways, or monetary refund flows**. No frontend application code is created in Phase 0.

---

## 1. Design Principles & Client Architecture Alignment

1. **Independent Next.js App Router Client (`ADR-0012`):** `client/` runs as a standalone `npm` Next.js application deployed separately on Vercel. Server Components render initial public search/catalog views and SSR-authenticated shells; Client Components are isolated to interactive islands (seat-map selection, forms, Better Auth client calls, and advisory polling).
2. **Contract-driven Type Safety (`ADR-0005`, `ADR-0012`):** All `/api/v1/*` API calls use TypeScript types generated from [openapi.yaml](openapi.yaml). Client-side Zod schemas mirror OpenAPI constraints for instant feedback while treating `server/` validation and `POST /api/v1/bookings` as authoritative.
3. **Better Auth Session UX (`ADR-0013`):** Authentication uses `better-auth/client` (`createAuthClient`) against `/api/auth/*` with `httpOnly` session cookies (`credentials: "include"` / `/api/*` rewrite). **Never store session tokens or JWTs in `localStorage` or `sessionStorage`.**
4. **Bangladesh Market Conventions (`ADR-0011`):**
   - **Time:** All schedules, search dates, and trip timestamps display in **`Asia/Dhaka` (UTC+6)** with explicit timezone labeling (e.g., `07:00 BST (Dhaka)`), while API payloads send UTC ISO 8601 instants and `YYYY-MM-DD` `serviceDateDhaka`.
   - **Money:** Integer `poisha` is formatted via `Intl.NumberFormat` as `BDT` (`৳ 550.00` or `BDT 550` per `Q-004`/`Q-009`), never computed with floats.
   - **Localization (`TODO(Q-009)`):** Every visible label, validation message, and error banner uses externalized `i18n` message keys (`en` / `bn`) so Bengali and/or English can be activated without rewriting components.
5. **Booking Integrity First:** Seat availability shown during search and seat selection is visibly labeled **Advisory**. The UI explicitly protects against double submissions using disabled/loading states + stable client-generated `Idempotency-Key` headers and handles `409 Conflict` gracefully without losing passenger input.
6. **Accessible by Default (`NFR-037`–`NFR-042`):** Target **WCAG 2.1 AA** (`TODO(Q-015)`), full keyboard operability, screen-reader live announcements, and non-color-only seat indicators.

---

## 2. Sitemap, Information Architecture & Navigation

### 2.1 Application Route Map (Next.js App Router)

```text
/                                   Public home + Journey Search hero
/trips                              Search results (origin, destination, serviceDateDhaka)
/trips/[tripId]                     Trip detail & stop timeline + Advisory Seat Map
/bookings/new                       Passenger details & booking review (requires auth; preserves selection across login)
/bookings/[bookingId]/confirmation  Confirmed booking summary & PNR reference (no payment notice)

/auth/login                         Sign in (Better Auth email + password)
/auth/register                      Passenger self-registration
/auth/two-factor                    TOTP MFA challenge for operator/admin (TODO Q-018)
/auth/forgot-password               Password reset request (conditional on TODO Q-018)
/auth/reset-password                Password reset completion (conditional on TODO Q-018)

/dashboard                          Passenger dashboard (upcoming trips, recent bookings, quick search)
/bookings                           Passenger booking history (cursor-paginated, filterable)
/bookings/[bookingId]               Booking detail, ticket view (TODO Q-006), and cancellation modal
/profile                            Own account & passenger profile management (/users/me + /passengers/me)

/operator                           Operator Staff Console overview (scoped to assigned operatorId)
/operator/stations                  Stations list, create/edit drawer, archive action
/operator/routes                    Routes & ordered stops builder + archive
/operator/trains                    Trains, coaches & seats manager (100-seat data capacity)
/operator/fares                     Fare rules table & editor (TODO Q-004)
/operator/schedules                 Service calendars & scheduled trips (create draft, publish, cancel)
/operator/bookings                  Operator-scoped bookings list & staff cancellation (TODO Q-012)
/operator/reports                   Operator-scoped booking & occupancy summary (TODO Q-010)

/admin                              Platform Admin Console overview
/admin/operators                    Operators CRUD + archive
/admin/operators/[operatorId]       Operator detail & staff membership assignment/revocation
/admin/users                        Platform users list, role assignment (last-admin guard), disable
/admin/audit-events                 Immutable audit log explorer (cursor-paginated, bounded filters)
```

### 2.2 Navigation Architecture by Viewport & Role

| Context | Primary Navigation | Secondary / Utility Navigation | Access Guard Behavior |
|---|---|---|---|
| **Public / Passenger (Desktop ≥1024px)** | Top header bar: Brand logo, `Search Trains`, `My Bookings` (when signed in) | Language switcher (`TODO(Q-009)`), `Sign In` / `Register` or User menu (`Dashboard`, `Profile`, `Sign Out`) | Unauthenticated visit to `/bookings/new` or `/dashboard` redirects to `/auth/login?next=...` preserving query/seat state. |
| **Public / Passenger (Mobile <640px)** | Top compact header (logo + menu drawer trigger) + sticky bottom CTA during seat selection | Slide-over drawer for `Search`, `My Bookings`, `Profile`, `Language`, `Sign Out` | Touch targets `>= 44×44px`. |
| **Operator Console (`/operator/*`)** | Persistent left sidebar (`240px`, collapsible on tablet/drawer on mobile): `Overview`, `Stations`, `Routes`, `Trains & Seats`, `Fares`, `Schedules`, `Bookings`, `Reports` | Top context badge displaying active `Operator` name/code (read-only, derived from `operator_memberships`), User menu, `Switch to Passenger View` | Server-layout check via `/api/v1/users/me`; non-`operator`/`admin` users receive `403` access-denied screen (never expose staff UI bundles). |
| **Admin Console (`/admin/*`)** | Persistent left sidebar: `Overview`, `Operators`, `Users & Roles`, `Audit Trail`, plus quick links to `/operator/*` | Environment/role badge (`Platform Admin`), MFA status badge (`Q-018`), `Sign Out` | Strict `admin` role gate; `403` screen if unauthorized. |

---

## 3. User-Flow Diagrams (Mermaid)

### 3.1 Passenger Search, Seat Selection & Atomic Booking (with `409` Recovery)

```mermaid
flowchart TD
    Home(["/ Home or /trips"]) --> SearchForm["Enter Origin, Destination, Asia/Dhaka Date"]
    SearchForm --> ValidateSearch{"Valid inputs & distinct stations?"}
    ValidateSearch -- "No" --> SearchErr["Inline field errors (role=alert)"]
    ValidateSearch -- "Yes" --> Results["Render /trips?origin=... (Advisory counts)"]
    Results -- "0 trips" --> EmptyTrips["Empty state: suggest nearby dates / clear filters"]
    Results -- "Select trip" --> SeatPage["/trips/[tripId] Advisory Seat Map"]
    SeatPage --> SelectSeats["Select available seat(s) (TODO Q-002 max limit)"]
    SelectSeats --> Continue["Click Continue to Booking"]
    Continue --> AuthGate{"Authenticated session?"}
    AuthGate -- "No" --> Login["/auth/login?next=/bookings/new (preserve selected seatIds)"]
    Login --> ReviewPage
    AuthGate -- "Yes" --> ReviewPage["/bookings/new Passenger Details + Review (No Payment Notice)"]
    ReviewPage --> Submit["Submit POST /api/v1/bookings + Idempotency-Key"]
    Submit --> Outcome{"API Response"}
    Outcome -- "201 Created" --> Confirm["/bookings/[id]/confirmation (Show PNR reference, no payment)"]
    Outcome -- "409 Seat Conflict" --> ConflictBanner["Alert banner + preserve passenger inputs + link back to /trips/[tripId] to reselect"]
    ConflictBanner --> SeatPage
    Outcome -- "422 / 503" --> RecoverableErr["Show RFC 7807 message + correlationId + Retry with same Idempotency-Key"]
```

### 3.2 Better Auth Authentication & Privileged MFA Flow (`ADR-0013`)

```mermaid
sequenceDiagram
    autonumber
    actor U as User (Passenger / Staff / Admin)
    participant C as Next.js Client (/auth/login)
    participant BA as NestJS Better Auth (/api/auth/*)
    participant API as NestJS /api/v1/users/me

    U->>C: Submit email + password
    C->>BA: POST /api/auth/sign-in/email (credentials: include)
    alt Invalid credentials or disabled
        BA-->>C: 401/403 generic error
        C-->>U: Generic message ("Invalid email or password")
    else MFA required (operator / admin per Q-018)
        BA-->>C: 200 { twoFactorRedirect: true }
        C-->>U: Redirect to /auth/two-factor
        U->>C: Enter 6-digit TOTP code
        C->>BA: POST /api/auth/two-factor/verify-totp
        BA-->>C: 200 Set httpOnly session_token cookie
    else Standard login success
        BA-->>C: 200 Set httpOnly session_token cookie
    end
    C->>API: GET /api/v1/users/me (cookieAuth)
    API-->>C: Role + operatorMemberships
    C-->>U: Redirect to ?next, /dashboard, /operator, or /admin
```

### 3.3 Passenger Booking History & No-Refund Cancellation

```mermaid
flowchart TD
    Dash["/dashboard or /bookings"] --> List["Cursor-paginated Booking Cards (Status filter)"]
    List --> Detail["/bookings/[bookingId] Snapshotted Trip, Seats & Passengers"]
    Detail --> Eligible{"Status == confirmed & eligible TODO(Q-001)?"}
    Eligible -- "No" --> ReadOnly["Show status badge & policy reason (no Cancel CTA)"]
    Eligible -- "Yes" --> OpenModal["Click Cancel Booking -> Confirmation Modal"]
    OpenModal --> Notice["Display prominent notice: 'No monetary refund is issued in v1'"]
    Notice --> ConfirmCancel["Confirm -> POST /api/v1/bookings/[id]/cancel + Idempotency-Key"]
    ConfirmCancel --> CancelResult{"API Result"}
    CancelResult -- "200 OK" --> Updated["Show Cancelled badge + refundIssued: false confirmation"]
    CancelResult -- "409 / 422" --> PolicyErr["Show RFC 7807 reason (e.g., cut-off passed or already cancelled)"]
```

### 3.4 Operator Catalog/Schedule Publishing & Admin Governance

```mermaid
flowchart LR
    subgraph Admin["Admin Console (/admin/*)"]
        A1["Create Operator (/admin/operators)"] --> A2["Manage Users & Assign role=operator (/admin/users)"]
        A2 --> A3["Assign Operator Membership (/admin/operators/[id])"]
        A3 --> A4["Review Immutable Audit Events (/admin/audit-events)"]
    end

    subgraph Operator["Operator Console (/operator/*)"]
        O1["Define Stations & Routes"] --> O2["Define Train, Coaches & Seats (capacity as data)"]
        O2 --> O3["Define Fares TODO(Q-004)"]
        O3 --> O4["Create Draft Trip / Service Calendar"]
        O4 --> O5["Publish Trip (draft -> bookable)"]
        O5 --> O6["Monitor Operator Bookings & Reports"]
    end

    A3 -.->|"Grants scoped access"| O1
```

---

## 4. Dashboards

### 4.1 Passenger Dashboard (`/dashboard`)

- **Purpose:** Give returning passengers immediate visibility into active travel, fast re-entry into journey search, and direct access to cancellations/tickets.
- **Sections:**
  1. **Compact Quick-Search Bar:** Origin, Destination, `Asia/Dhaka` Date → jumps directly to `/trips`.
  2. **Upcoming Trips (max 3 cards):** Shows public `reference` (PNR), train name/code, origin → destination, `Asia/Dhaka` departure time, seat labels, status badge (`Confirmed` or `Held` if `Q-011` approved), and quick links (`View Ticket`, `Cancel`).
  3. **Recent Activity / History Link:** Link to `/bookings` (full cursor-paginated history).
  4. **Account Completeness Prompt:** Only shown if required profile fields (`TODO(Q-007)`) or email verification (`TODO(Q-018)`) are pending.

### 4.2 Operator Staff Console Dashboard (`/operator`)

- **Purpose:** Operational command center strictly scoped to the authenticated staff member's `operatorId`.
- **Sections:**
  1. **Scoped KPI Summary Strip (`TODO(Q-010)`):** Today's Bookable Trips, Total Confirmed Bookings (bounded range), Occupancy Rate, Cancellations — fetched from bounded `GET /api/v1/reports/bookings-summary` (never unbounded aggregations).
  2. **Catalog Readiness Checklist:** Alerts if trains have fewer defined seats than `configuredSeatCount`, or routes have no active fares (`Q-004`), or trips remain in `draft`.
  3. **Today's Departures Table (`GET /api/v1/staff/trips`):** Columns: Train, Route, `Asia/Dhaka` Departure, Status (`draft` / `bookable` / `closed` / `cancelled`), Capacity (`100` modeled as data), Quick Actions (`Publish`, `View Bookings`, `Manage`).
  4. **Quick Actions:** `+ Create Station`, `+ Create Route`, `+ Create Trip`.

### 4.3 Platform Admin Dashboard (`/admin`)

- **Purpose:** Platform governance, operator onboarding, user/role administration, and immutable audit visibility (`FR-010`, `FR-011`).
- **Sections:**
  1. **Platform Health & Readiness Card:** Live status from `GET /api/v1/health/ready` (MongoDB Atlas indicator) + link to operational status.
  2. **Governance Summary:** Active Operators count, Total Staff Memberships, Privileged MFA adoption indicator (`TODO(Q-018)`).
  3. **Recent Privileged Audit Events Feed (top 10):** Latest immutable rows from `GET /api/v1/admin/audit-events` (`occurredAtUtc` formatted in `Asia/Dhaka` + UTC tooltip, actor role, action, entity type, `correlationId`) with `View Full Audit Trail` link.
  4. **Admin Quick Actions:** `+ Create Operator`, `Manage Users & Roles`, `Assign Staff Membership`.

---

## 5. Page-by-Page Wireframes

### 5.1 Public Home & Journey Search (`/`)

```text
+-------------------------------------------------------------------------+
| [Logo: BD Rail]        Search Trains        My Bookings   [EN|BN] [Sign In] |
+-------------------------------------------------------------------------+
|  Book Railway Tickets Across Bangladesh                                 |
|  Real-time seat selection · No online payment required in v1            |
|                                                                         |
|  +-------------------------------------------------------------------+  |
|  | From Station *      | To Station *        | Travel Date (Dhaka) * |  |
|  | [DAC - Dhaka v] [⇄] | [CGP - Chattogram v]| [2026-12-20       ]   |  |
|  |                                             [ Search Trains ]     |  |
|  +-------------------------------------------------------------------+  |
+-------------------------------------------------------------------------+
|  How Booking Works (v1)                                                 |
|  [1. Search Trips]   [2. Pick Seat(s)]   [3. Instant Confirmation]      |
|  (Advisory availability) (100 seats/train) (No online payment in v1)    |
+-------------------------------------------------------------------------+
```

### 5.2 Search Results (`/trips`)

```text
+-------------------------------------------------------------------------+
| Compact Search Bar: [DAC] ⇄ [CGP] | [2026-12-20] | [Update Search]      |
+-------------------------------------------------------------------------+
| Showing 4 bookable trips · Times in Asia/Dhaka (BST)                    |
| Sort: [Departure Time: Earliest v]   Notice: Seat counts are advisory.  |
+-------------------------------------------------------------------------+
| +---------------------------------------------------------------------+ |
| | 701 · Suborno Express                        [ Advisory: 42 seats ] | |
| | 07:00 BST (DAC)  ────── 5h 30m ──────▶  12:30 BST (CGP)             | |
| | Date: 20 Dec 2026 · From BDT 550 TODO(Q-004)     [ Select Seats → ] | |
| +---------------------------------------------------------------------+ |
| +---------------------------------------------------------------------+ |
| | 703 · Mohanagar Provati                      [ Advisory: 0 seats ]  | |
| | 07:45 BST (DAC)  ────── 6h 10m ──────▶  13:55 BST (CGP)             | |
| | Date: 20 Dec 2026 · Sold Out (Advisory)          [ Sold Out (dis) ] | |
| +---------------------------------------------------------------------+ |
|                        [ Load More Trips ] (Cursor pagination)          |
+-------------------------------------------------------------------------+
```

### 5.3 Trip Detail & Interactive Advisory Seat Map (`/trips/[tripId]`)

```text
+-------------------------------------------------------------------------+
| ← Back to Search Results                                                |
| 701 · Suborno Express | DAC → CGP | 20 Dec 2026 · Departs 07:00 BST     |
| [ⓘ Availability is advisory until booking submission]  [↻ Refresh Map]  |
+-----------------------------------+-------------------------------------+
| COACHES (TODO Q-002 layout/classes)| SELECTED SEATS SUMMARY              |
| [Coach KA (25)] [Coach KHA (25)]..|                                     |
|                                   | Selected:                           |
| Legend (Color + Icon + Text):     | • Coach KA · Seat 12  BDT 550       |
| [○] Available  [×] Taken  [✓] You | • Coach KA · Seat 13  BDT 550       |
|                                   | ----------------------------------- |
| +-------------------------------+ | Total: BDT 1,100 TODO(Q-004)        |
| | [Front / Engine]              | | Payment: Not required in v1         |
| |  ○1   ○2    |   ×3   ×4       | |                                     |
| |  ○5   ○6    |   ✓12  ✓13      | | [ Continue to Passenger Details → ] |
| |  ...  (Arrow-key grid)        | |                                     |
| +-------------------------------+ +-------------------------------------+
| Route Stops Timeline: DAC (07:00) → BBJ (08:45) → CGP (12:30)           |
+-------------------------------------------------------------------------+
```

### 5.4 Passenger Details & Booking Review (`/bookings/new`) & Confirmation (`/bookings/[id]/confirmation`)

```text
+-------------------------------------------------------------------------+
| Step 1: Seats ✓   →   Step 2: Passenger Details   →   Step 3: Confirmed |
+-----------------------------------+-------------------------------------+
| PASSENGER DETAILS (1 per seat)    | BOOKING SUMMARY                     |
|                                   | 701 · Suborno Express               |
| Seat KA-12                        | DAC → CGP · 20 Dec 2026 · 07:00 BST |
| Full Name * [Rahim Uddin        ] | Seats: KA-12, KA-13                 |
| Identity Fields TODO(Q-007):      | Total: BDT 1,100 TODO(Q-004)        |
| [Phone / Age / NID per Q-007    ] |                                     |
|                                   | [ⓘ No online payment in v1. Your    |
| Seat KA-13                        |  booking confirms immediately.]     |
| Full Name * [Karim Uddin        ] |                                     |
|                                   | [ Confirm Booking ] (Idempotent)    |
+-----------------------------------+-------------------------------------+

--- Confirmation Screen (/bookings/[id]/confirmation) ---
+-------------------------------------------------------------------------+
| [✓] Booking Confirmed                                                   |
| Booking Reference (PNR): [ RLY-TODO-Q006 ]   Status: CONFIRMED          |
| No online payment is required in v1.                                    |
|                                                                         |
| Trip: 701 Suborno Express | DAC (07:00 BST) → CGP (12:30 BST)           |
| Passengers: Rahim Uddin (KA-12) · Karim Uddin (KA-13)                   |
| Notification status: Queued asynchronously (TODO Q-008)                   |
|                                                                         |
| [ View in My Bookings ]   [ Print Ticket TODO(Q-006/Q-014) ]            |
+-------------------------------------------------------------------------+
```

### 5.5 Auth Screens (`/auth/login`, `/auth/register`, `/auth/two-factor`)

- **`/auth/login`:** Email input, Password input (with show/hide toggle), `Forgot password?` link (`TODO(Q-018)`), `Sign In` submit button, generic error banner on failure (`Invalid email or password`), link to `/auth/register`.
- **`/auth/register`:** Full Name, Email, Password (live policy checklist), Confirm Password, privacy notice placeholder (`TODO(Q-013)`), `Create Account` button.
- **`/auth/two-factor`:** 6-digit TOTP numeric code input (`inputMode="numeric"`, `autoComplete="one-time-code"`), `Verify Code` button, generic invalid-code alert (`TODO(Q-018)`).

### 5.6 Passenger Dashboard, Bookings & Profile (`/dashboard`, `/bookings`, `/bookings/[id]`, `/profile`)

- **`/bookings`:** Filter tabs (`All`, `Confirmed`, `Cancelled`, `Held/Expired` if `Q-011`), optional PNR search (`reference`), cursor-paginated booking cards.
- **`/bookings/[id]`:** Snapshotted trip/fare/passenger details (preserved even if catalog changes later), `Cancel Booking` button opening confirmation modal with explicit `"No monetary refund is issued in v1"` banner (`FR-007`).
- **`/profile`:** Two tabs or stacked cards: Account Identity (`GET /api/v1/users/me` — email, role, MFA status) and Passenger Profile (`GET`/`PATCH /api/v1/passengers/me` — `fullName`, `phone` `Q-007`, `preferredLocale` `Q-009`, optimistic `version` check).

### 5.7 Operator Console (`/operator/*`) & Admin Console (`/admin/*`)

```text
+--------------------+----------------------------------------------------+
| [Operator Badge]   | Scheduled Trips (/operator/schedules)              |
| BD Railway (BR)    | Filters: [Date: 2026-12-20] [Route v] [Status v]   |
|                    |                                    [+ Create Trip] |
| • Overview         |----------------------------------------------------|
| • Stations         | Train | Route   | Dep (BST) | Cap | Status | Acts  |
| • Routes           | 701   | DAC-CGP | 07:00     | 100 | Draft  | [Pub] |
| • Trains & Seats   | 703   | DAC-CGP | 07:45     | 100 | Bookable|[Can] |
| • Fares            |                                                    |
| • Schedules        | [Load More]  (All writes emit audit_events)        |
| • Bookings         +----------------------------------------------------+
| • Reports          | [Admin /admin/users]                               |
|                    | Filter: [Role v] [Status v]                        |
|                    | Email           | Role     | Status | Actions      |
|                    | staff@rail.bd   | operator | active | [Role][Dis.] |
+--------------------+----------------------------------------------------+
```

- **Catalog CRUD (`/operator/stations`, `/routes`, `/trains`, `/fares`):** Consistent master-detail / slide-over drawer pattern. Every write sends `version` on `PATCH`; delete buttons are replaced by **Archive** confirmation dialogs (`POST .../{id}/archive`).
- **Admin Audit Trail (`/admin/audit-events`):** Bounded filter bar (`entityType`, `entityId`, `actorId`, `operatorId`, `fromUtc`, `toUtc`), read-only table displaying `occurredAtUtc` (`Asia/Dhaka` + UTC), `actorRole`, `action`, `entityType`, `correlationId`, and expandable JSON viewer for `redactedSummary`.

---

## 6. Reusable UI Component Catalog

| Component | Type (RSC / Client) | Responsibility & Key Props / Behavior |
|---|---|---|
| `AppShell` / `StaffShell` | Server + Client drawer | Role-aware navigation, operator scope badge, skip-to-content link, `i18n` header slot. |
| `JourneySearchForm` | Client | Origin/destination station comboboxes (prefix search via `GET /stations`), swap button, `Asia/Dhaka` date picker, prevents `origin === destination`. |
| `TripSummaryCard` | Server | Renders train code/name, BST departure/arrival, duration, advisory available badge, starting fare (`TODO(Q-004)`), CTA. |
| `InteractiveSeatMap` | Client | Coach tabs + keyboard-navigable seat grid (`arrow` keys / `Tab`), **dual-encoded states** (shape + label + color): Available (`○`), Selected (`✓`), Unavailable (`×`). Announces selection changes via `aria-live="polite"`. |
| `BookingSummaryPanel` | Client | Sticky desktop summary / mobile bottom sheet showing selected seats, per-seat fare, `BDT` total (`Intl.NumberFormat`), and explicit `"No payment required in v1"` badge. |
| `PnrTicketCard` | Server | Displays `reference`, QR/barcode placeholder (`TODO(Q-006)`), snapshotted route/times/passengers, and no-payment/no-refund notices. |
| `DataTable` + `CursorPager` | Client / Server | Accessible `<table>` with `aria-sort` on allowlisted columns and `Load More` / cursor pagination footer (`meta.nextCursor`). |
| `FormField` + `ProblemAlert` | Client | Accessible `<label>`, `aria-describedby` helper/error text, `aria-invalid`, and RFC 7807 `ProblemDetails` banner mapping `errors[].field` directly to inputs and showing `correlationId` on `5xx`/`409`. |
| `ConfirmActionModal` | Client | Focus-trapped dialog (`Esc` closes, returns focus to trigger) used for **Archive** and **Cancel Booking** (displays mandatory `"No monetary refund in v1"` alert). |
| `StatusBadge` | Server | Semantic badges with icon + text (never color-only) for `confirmed`, `cancelled`, `held`, `draft`, `bookable`, `archived`. |
| `LiveAnnouncer` | Client | Global `aria-live="polite"` and `aria-live="assertive"` regions for async seat-map refreshes, form submission results, and conflict alerts. |

---

## 7. Forms, Validation States & RFC 7807 Error Handling

### 7.1 Form Validation Strategy

1. **Client-side Zod schemas** align with [openapi.yaml](openapi.yaml) (`minLength`, `maxLength`, UUID format, integer bounds, `YYYY-MM-DD`, `HH:mm`, `additionalProperties: false` equivalent stripping).
2. **Trigger policy:** Validate on blur/submit (never aggressively on first keystroke), re-validate on change once a field has an error, and focus the first invalid field on submit failure.
3. **Double-submit & Idempotency protection:** Booking creation, booking cancellation, and hold confirmation generate a fresh UUIDv4/v7 `Idempotency-Key` per user action attempt. While in-flight, the submit button disables (`aria-busy="true"`). If a network timeout (`503`) occurs, retrying **reuses the same `Idempotency-Key`**; changing selected seats or passengers generates a new key.
4. **Server Error Mapping:** RFC 7807 `errors: [{ field, code, message }]` binds automatically to matching form fields; top-level `detail` + `correlationId` render in `ProblemAlert`.

### 7.2 Key Forms Matrix

| Form | Fields & Client Validation | Key Server Error Codes Handled |
|---|---|---|
| **Sign Up** (`/auth/register`) | `name` (non-empty), `email` (valid email), `password` (OWASP policy min length), `confirmPassword` (match) | `422` validation, `429` rate limit (generic anti-enumeration guidance). |
| **Sign In** (`/auth/login`) | `email`, `password` (non-empty) | `401` generic `"Invalid email or password"`, `403` account disabled, `429` `Retry-After` countdown. |
| **Profile** (`/profile`) | `fullName` (`1..120`), `phone` (`TODO(Q-007)`), `preferredLocale` (`en \| bn`, `Q-009`), hidden `version` | `409` `OPTIMISTIC_LOCK_CONFLICT` ("Profile updated elsewhere — reload latest"), `422`. |
| **Journey Search** (`/`, `/trips`) | `originStationId`, `destinationStationId` (`!== origin`), `serviceDateDhaka` (`YYYY-MM-DD`, `>= today` in `Asia/Dhaka`) | `400` / `422` inline field errors, `429`. |
| **Create Booking** (`/bookings/new`) | `passengers[]` 1-to-1 with `seatIds[]`: `fullName` (`1..120`), `identityFields` (`TODO(Q-007)`) | `409` `INVENTORY_SEAT_ALREADY_ALLOCATED` (preserve form + prompt seat reselection), `422` `TRIP_NOT_BOOKABLE`, `503` retryable banner. |
| **Cancel Booking** (`/bookings/[id]`) | Optional `reason` (`<= 500`), optional `seatIds[]` (`TODO(Q-001)`), explicit acknowledgment of no-refund notice | `409` `BOOKING_ALREADY_CANCELLED`, `422` `CANCELLATION_NOT_ELIGIBLE` (cut-off passed), `403`/`404`. |
| **Staff Catalog / Schedule Forms** | Unique `code`, `configuredSeatCount >= 1`, monotonic route stop sequences, `baseAmountPoisha >= 0` (`BDT`), `HH:mm` + `YYYY-MM-DD`, `version` on edit | `409` `CATALOG_DUPLICATE_CODE` / `OPTIMISTIC_LOCK_CONFLICT`, `422` `CAPACITY_LIMIT_EXCEEDED` / `INVALID_ROUTE_STOPS`. |
| **Admin Role / Membership** | Valid `role` enum, `userId` UUID, `staffRole` (`TODO(Q-012)`) | `422` `LAST_ADMIN_PROTECTED`, `409` duplicate membership. |

---

## 8. Loading, Empty, Success & Error States

| View / Action | Loading State | Empty State | Success State | Error State & Recovery |
|---|---|---|---|---|
| **Trip Search (`/trips`)** | 4 skeleton `TripSummaryCard` rows + `aria-busy="true"` | "No bookable trains found for this route and date" + quick buttons for next day / swap direction | Advisory trip list + clear BST time & advisory badge | `429` cooldown banner; `503` retry button; `422` inline search bar highlight. |
| **Seat Map (`/trips/[id]`)** | Skeleton coach tabs + seat grid placeholders | "No seats configured for this trip" (staff misconfiguration fallback) | Interactive dual-encoded seat grid + sticky summary | `404` trip not found; `429`/`503` retry refresh; `409` conflict redirects back with highlighted unavailable seats removed. |
| **Booking Submit (`/bookings/new`)** | Disabled button (`"Confirming booking..."`) + spinner + locked inputs | N/A | Redirect to `/bookings/[id]/confirmation` + `aria-live` announcement + PNR copy button | `409` conflict alert with `"Reselect Seats"` link (preserves passenger fields); `503` `"Retry with same request"` reusing `Idempotency-Key`. |
| **Passenger Bookings (`/bookings`)** | 3 skeleton booking cards | "You have no bookings yet" + CTA `"Search Trains"` | Paginated booking cards with `Load More` (`hasMore`) | `401` session expired → redirect `/auth/login?next=/bookings`; `503` retry. |
| **Staff Catalog / Schedules** | Table skeleton rows | "No [stations/routes/trips] yet" + primary `+ Create` CTA | Toast/banner confirmation + optimistic list refresh + audit badge | `409` stale `version` → `"Reload latest record"` action; `403` forbidden notice. |
| **Admin Audit Trail (`/admin/audit-events`)** | Table skeleton rows | "No audit events match the selected filters" + `"Reset Filters"` | Read-only rows with expandable `redactedSummary` | `400`/`422` invalid date range; `503` retry. |

---

## 9. Responsive Design & Accessibility (WCAG 2.1 AA)

### 9.1 Responsive Breakpoints

| Breakpoint | Layout Behavior |
|---|---|
| **Mobile (`< 640px`)** | Single-column forms and cards; compact search header; seat map scrolls cleanly within coach tabs (`min 44×44px` seat buttons); **sticky bottom bar** displays selected count, `BDT` total, and `Continue` button; staff tables collapse to stacked summary cards or horizontal scroll with sticky first column. |
| **Tablet (`640px – 1023px`)** | 2-column search inputs; collapsible staff/admin drawer sidebar; seat map + summary stack or `7/5` split. |
| **Desktop (`>= 1024px`)** | Centered `1200px` max-width container for passenger flows; persistent `240px` sidebar for `/operator` & `/admin`; `8/4` sticky sidebar split on `/trips/[tripId]` and `/bookings/new`. |

### 9.2 Accessibility Checklist (`NFR-037`–`NFR-042`)

- **Keyboard operability:** Full `Tab` navigation, `Skip to main content` link at top of every page, focus-trapped modals (`Esc` closes, restores focus), and roving `tabindex` + arrow keys inside `InteractiveSeatMap`.
- **Non-color state encoding:** Seat availability and status badges always pair color with distinct icons (`○`, `✓`, `×`), border contrast (`>= 3:1` UI components), and descriptive `aria-label` (e.g., `"Coach KA Seat 12, Available, Window"` or `"Coach KA Seat 3, Unavailable"`).
- **Contrast & typography:** Minimum `4.5:1` contrast for normal text and `3:1` for large text/focus outlines; visible `2px` focus ring on all interactive controls; Bengali/Bangla Unicode font fallback (`Noto Sans Bengali` / system Bengali stack) alongside Latin UI font (`Q-009`).
- **Screen-reader announcements:** Async state changes (seat selected/deselected, seat map refreshed, `409` conflict, booking confirmed, booking cancelled) emit polite/assertive messages in `LiveAnnouncer`.
- **Semantic HTML:** Native `<button>`, `<a>`, `<form>`, `<label>`, `<table>` with `<th scope="col|row">`, and landmark regions (`<header>`, `<nav>`, `<main>`, `<footer>`).

---

## 10. Unresolved UX & Product Dependencies (`TODO(Q-xxx)`)

| Question ID | Impact on Client UI/UX |
|---|---|
| **Q-001** | Whether `/bookings/[id]` cancel modal supports partial seat checkboxes (`seatIds[]`), displays a cut-off countdown, or shows staff override controls. |
| **Q-002** | Exact coach tabs, seat classes, berth icons (lower/upper/chair), numbering, and max selectable seats per booking in `InteractiveSeatMap`. |
| **Q-004, Q-014** | Fare breakdown rows (base fare, discounts, VAT/taxes), starting-fare display on `/trips`, and whether a printable receipt/invoice layout is needed. |
| **Q-005, Q-016** | Boarding/alighting segment selector on `/trips/[id]` (if segment booking is approved) and whether `InteractiveSeatMap` auto-polls at an interval or relies on manual refresh + submit-time revalidation. |
| **Q-006, Q-007** | Public PNR `reference` display format, printable ticket layout, and exact passenger input fields (`phone`, age/DOB, gender, NID/passport) on `/bookings/new` and `/profile`. |
| **Q-008, Q-009** | Confirmation screen notification channel text (email/SMS) and whether Bengali, English, or a live `[EN | বাং]` switcher is required in v1. |
| **Q-010, Q-012** | Operator KPI cards/export buttons (`/operator/reports`), staff on-behalf booking UI, and whether `operator` has read-only access to scoped audit events. |
| **Q-011, Q-018, Q-019** | Hold countdown timer & `/confirm` step (if holds exist), `/auth/two-factor` + email verification/password-reset screens, and staff trip cancellation disruption warning modal (`Q-019`). |
