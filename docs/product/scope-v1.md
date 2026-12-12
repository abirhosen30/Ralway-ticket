# V1 Scope and Requirements

> **Status:** Draft for approval · **Owner:** Product/Architecture · **Last updated:** 2026-12-12

This document is the master source for v1 scope, functional requirements, assumptions, and open questions. If another document contradicts it, stop and resolve the conflict rather than choosing silently.

---

## 1. Resolved decisions

The following answers were explicitly provided by the project owner and are treated as settled for v1.

| Topic | Decision |
|---|---|
| Product | Railway ticket booking system for a single railway operator, with an operator-ready data model for future multi-operator support. |
| Market | Bangladesh. Currency **BDT**, timezone **Asia/Dhaka**. UI languages TBD. |
| Stack | TypeScript, NestJS on Express (`server/`), Next.js/React (`client/`), MongoDB Atlas, Vercel, `npm` (separate projects, no monorepo). |
| Authentication | Better Auth (MongoDB adapter, email + password, Argon2id, `httpOnly` session cookies + JWT plugin, RBAC). |
| Roles | `passenger`, `operator`, `admin`. |
| Capacity | **100 seats per train** in v1. Capacity is modeled as data; the exact semantics and layout are open. |
| Payments | **No online payments in v1.** No payment gateway, no card data. |
| Refunds | **No monetary refunds in v1.** Cancellation releases seats only. |
| Cancellation | In scope, subject to a policy that is still to be defined (Q-001). |
| Notifications | In scope. Channel, provider, templates, and triggers are TBD (Q-008). |
| Reporting | In scope. KPIs and exports are TBD (Q-010). |
| Deployment | Vercel hosts the web app and API; MongoDB Atlas is the database. Revisit hosting as usage grows. |
| Tenancy | Single operator in v1; operator-scoped access paths from day one. |

### 1.1 Conflict resolution log

These conflicts appeared in the initial requirement gathering and were resolved explicitly.

| Conflict | Resolution |
|---|---|
| “Real payments” was selected in the initial scope list, but the payment answer said “no payments in v1.” | No payments and no refunds in v1. Cancellation remains, without money movement. |
| “100 sets per train” was ambiguous. | Treated as **100 seats per train** for v1. Coach/berth layout and per-trip semantics remain open (Q-002, Q-003). |
| Vercel was selected for deployment; the architect recommended a separate long-running API host. | Vercel hosts both web and API in v1. The risks and revisit triggers are recorded in ADR-0009. |
| “Single market” was selected without details. | Bangladesh is the v1 market; BDT and Asia/Dhaka apply. Languages remain open (Q-009). |

---

## 2. In-scope capabilities

| Area | Capability | Notes |
|---|---|---|
| Passenger web | Responsive search, seat/berth selection, booking, cancellation, accounts, profiles, booking history | Web only; no native apps in v1. |
| Accounts | Registration, login, logout, session management, profile management | Better Auth (email + password, Argon2id, `httpOnly` session cookies + JWT plugin). |
| Search | Find scheduled trips by origin, destination, and date | Availability is advisory; booking revalidates. |
| Seat selection | View and select from 100 seats per train | Layout, berth types, numbering, and classes TBD (Q-002). |
| Booking | Create and confirm a booking without payment | Atomic seat allocation; unique booking reference; idempotent. |
| Cancellation | Cancel an eligible booking and release its seats | Policy TBD (Q-001); no refund. |
| Notifications | Transactional messages for booking and cancellation events | Channel/provider/templates TBD (Q-008). |
| Staff console | Manage stations, routes, trains, schedules, fares, bookings | Operator-scoped; exact permissions TBD (Q-012). |
| Reporting | Bookings, occupancy, cancellations; operator/admin scope | KPIs and exports TBD (Q-010). |
| Administration | Manage users, roles, operators, audit visibility | Least privilege; audited. |
| Audit | Immutable records of privileged actions and booking state changes | Retention TBD (Q-013). |
| Security | Authentication, RBAC, validation, rate limiting, audit, secure headers | No payments, so no card-data scope. |

---

## 3. Out of scope for v1

| Item | Reason |
|---|---|
| Online payments, payment gateways, chargebacks | Explicitly deferred. |
| Monetary refunds and financial reconciliation | Explicitly deferred; cancellation is seat-release only. |
| Multi-operator onboarding or marketplace behavior | Future; data model is operator-ready. |
| Native mobile apps | Web-only v1. |
| Loyalty, promotions, marketing automation | Not selected for v1. |
| Real-time seat push over WebSockets | Incompatible with the v1 serverless deployment; polling/revalidation is assumed. |
| Any unlisted feature | Requires scope approval. |

> An item being absent from this table does not make it in scope. Only the capabilities in section 2 and the requirements below are approved.

---

## 4. Roles and permissions (provisional)

Exact permissions require approval (Q-012). This matrix expresses intent, not a finalized authorization policy.

| Capability | Public | Passenger | Operator | Admin |
|---|---|---|---|---|
| Search schedules and fares | Yes | Yes | Yes | Yes |
| Register / log in | Register/login | Yes | Yes (staff accounts) | Yes |
| Manage own profile | No | Own | Own | Own |
| Create a booking | No | Own | TBD (on behalf) | TBD |
| View bookings | No | Own | Operator scope | Global |
| Cancel a booking | No | Own, policy TBD | Operator scope, policy TBD | Global, policy TBD |
| Manage stations/routes/trains/schedules/fares | No | No | Operator scope | Global |
| Manage users and roles | No | No | No | Yes |
| Manage operators | No | No | No | Yes |
| View reports | No | No | Operator scope | Global |
| View audit records | No | No | TBD | Yes |

**Rules:**

- Authorization is enforced server-side on every request.
- Operator users must never see another operator's data.
- Admin actions are audited.
- UI visibility is not authorization.

---

## 5. Functional requirements

Each requirement is high-level. Acceptance criteria marked TBD depend on an open question.

### FR-001 — Accounts and authentication

**Actors:** passenger, operator, admin

**Description:** Users can register, authenticate via Better Auth, maintain an authenticated session, log out, and manage their own profile.

**Acceptance criteria:**

- A user can register with a unique email and a password that meets the approved policy.
- A user can log in via Better Auth and receives a signed `httpOnly`, `Secure`, `SameSite` session cookie backed by MongoDB `sessions` (with Better Auth JWT support via cookie cache and the `jwt` plugin where needed).
- Session revocation takes effect on logout, password change, or account disablement.
- Logout invalidates the active session.
- A user can view and update permitted profile fields.
- Passwords are hashed with Argon2id; no password or token appears in logs.
- Authentication endpoints are rate-limited and return generic failure messages.
- Email verification, password reset, and MFA requirements are pending Q-018.

**Dependencies:** Q-018, notification/email provider.

### FR-002 — Authorization and operator scoping

**Actors:** all authenticated roles

**Description:** Every endpoint enforces role and object-level authorization, including operator scope.

**Acceptance criteria:**

- Public endpoints are explicitly marked and reviewed.
- Every non-public endpoint requires a valid Better Auth session or verified JWT.
- A passenger can access only their own profile and bookings.
- An operator can access only data belonging to their operator.
- An admin can perform platform-level actions, all of which are audited.
- Negative tests exist for every role/endpoint pair.

**Dependencies:** Q-012.

### FR-003 — Catalog and schedule management

**Actors:** operator, admin

**Description:** Staff can maintain the railway catalog and define bookable trips.

**Acceptance criteria:**

- Staff can create, update, archive, and list stations, routes, route stops, trains, coaches, seats, and fares.
- Referenced records are archived, not hard-deleted.
- Invalid combinations are rejected with clear errors.
- Changes are audited.
- A scheduled trip can be made bookable with the approved capacity and seat layout.
- Fields, layout, fare rules, and schedule rules depend on Q-002, Q-004, and Q-005.

**Dependencies:** Q-002, Q-004, Q-005, Q-012.

### FR-004 — Journey search

**Actors:** public, passenger, operator, admin

**Description:** Users can search for scheduled trips by origin, destination, and date.

**Acceptance criteria:**

- Search accepts origin, destination, and a travel date.
- Results show the trip, relevant times, availability summary, and fare when defined.
- Results are paginated and do not expose PII.
- Availability shown is advisory and is revalidated during booking.
- No unbounded queries or heavy aggregations run in the request path.

**Dependencies:** Q-004, Q-005.

### FR-005 — Seat/berth selection

**Actors:** passenger, operator (where permitted), admin

**Description:** A user can view a trip's seat/berth layout and select seats for a booking.

**Acceptance criteria:**

- The seat map reflects the trip's defined layout and current active allocations.
- The v1 capacity is 100 seats per train, modeled as data rather than a hardcoded constant.
- Selected seats are clearly distinguished from available and unavailable seats.
- The UI is keyboard accessible and usable with assistive technology.
- A concurrent allocation conflict is handled gracefully at booking submission.
- Layout, berth types, numbering, classes, and restrictions depend on Q-002 and Q-003.

**Dependencies:** Q-002, Q-003.

### FR-006 — Create booking

**Actors:** passenger; operator/admin where permitted

**Description:** An authenticated user can create a booking that atomically reserves the selected seats.

**Acceptance criteria:**

- The request is authenticated, authorized, validated, and idempotent.
- Selected seats are revalidated inside the booking transaction.
- The booking, seat allocations, audit event, and notification outbox record are written atomically.
- A duplicate active allocation cannot be created; conflicts return `409`.
- A unique, human-readable booking reference is returned.
- The booking snapshots relevant trip, fare, and passenger details.
- No payment is requested or recorded.
- The response is not blocked by notification delivery.
- Passenger data fields, fare rules, hold/expiry policy, and reference format depend on Q-004, Q-006, Q-007, and Q-011.

**Dependencies:** FR-001, FR-002, FR-005, Q-004, Q-006, Q-007, Q-011.

### FR-007 — Cancel booking

**Actors:** passenger (own bookings), operator/admin (where permitted)

**Description:** An authorized user can cancel a booking and release its seats.

**Acceptance criteria:**

- The request is authenticated, authorized, validated, and idempotent.
- The booking status becomes cancelled and all active seat allocations are released atomically.
- An audit event and notification outbox record are written in the same transaction.
- The response clearly states that no monetary refund is issued in v1.
- Cancellation eligibility, cut-off, partial cancellation, fees, and no-show rules depend on Q-001.
- Staff cancellation permissions depend on Q-012.

**Dependencies:** FR-002, FR-006, Q-001, Q-012.

### FR-008 — Transactional notifications

**Actors:** system

**Description:** The system sends transactional notifications for approved events.

**Acceptance criteria:**

- Notifications are triggered from outbox records written in the same transaction as the state change.
- Delivery is asynchronous, retryable, and idempotent.
- Delivery failures do not roll back a confirmed booking.
- Templates and recipient rules are approved and versioned.
- No PII or secrets are written to application logs.
- Channels, provider, triggers, retry policy, and unsubscribe behavior depend on Q-008.

**Dependencies:** Q-008.

### FR-009 — Reporting and analytics

**Actors:** operator, admin

**Description:** Staff can view operational reports scoped to their operator; admins can view platform-wide reports.

**Acceptance criteria:**

- Reports cover approved metrics such as bookings, occupancy, and cancellations.
- Data is scoped by operator for operator users.
- Date ranges and filters are explicit and bounded.
- Heavy reports do not degrade the booking path; they are paginated, precomputed, or run asynchronously.
- Export formats and KPI definitions depend on Q-010.

**Dependencies:** Q-010, Q-012.

### FR-010 — Audit trail

**Actors:** system, admin

**Description:** Privileged and booking-state actions are recorded in an immutable audit trail.

**Acceptance criteria:**

- Audit records include actor, action, entity, timestamp, correlation ID, and a redacted change summary.
- Application code cannot update or delete audit records.
- Admin can query audit records within approved retention and access rules.
- Booking creation, cancellation, role changes, and operator changes are audited.
- Retention and access rules depend on Q-013.

**Dependencies:** Q-013, Q-012.

### FR-011 — Administration

**Actors:** admin

**Description:** Administrators manage users, roles, and operators.

**Acceptance criteria:**

- Admin can list, invite/provision, disable, and assign roles to users.
- Admin can create and manage operator records.
- Changes are audited.
- Privilege escalation paths are reviewed.
- Protection against removing the last administrator is required; the exact rule is TBD under Q-012.
- MFA is required for privileged roles before production unless the risk is formally accepted.

**Dependencies:** Q-012, Q-018.

---

## 6. Assumptions

Assumptions must be confirmed or corrected. They are not substitute business rules.

| ID | Assumption | Confirm via |
|---|---|---|
| A-001 | “100 seats per train” is modeled as capacity per scheduled trip/departure. | Q-003 |
| A-002 | `operator` means railway staff acting within one operator; `admin` is platform-level. | Q-012 |
| A-003 | v1 serves one operator, but operator-owned records carry `operatorId` and access is scoped. | Architecture decision |
| A-004 | Bookings are confirmed without payment; cancellation releases seats and moves no money. | Resolved decision |
| A-005 | Notifications are transactional only, not marketing. | Q-008 |
| A-006 | The v1 client is a responsive web app; no native apps. | Scope |
| A-007 | Bangladesh is the single v1 market; BDT and Asia/Dhaka apply. UI languages are unresolved. | Q-009 |
| A-008 | Vercel hosts the web app and API; MongoDB Atlas is the database. | Resolved decision |
| A-009 | Seat/berth selection cannot be implemented until the layout and capacity semantics are defined. | Q-002, Q-003 |
| A-010 | Every confirmed booking has a unique, human-readable reference separate from internal IDs. | Q-006 |
| A-011 | Cancellation requires an authenticated actor and an approved policy. | Q-001 |

---

## 7. Dependencies and external services

| Dependency | Purpose | Status |
|---|---|---|
| Vercel | Web and API hosting, preview deployments, cron | Selected for v1 |
| MongoDB Atlas | Primary database, transactions, backups | Selected for v1 |
| Email delivery provider | Account verification/password reset and email notifications | TBD (Q-008, Q-018) |
| SMS provider | Optional notification channel | TBD (Q-008) |
| Legal/privacy review | Retention, consent, privacy notice, consumer rules | TBD (Q-013) |
| Tax/accounting review | Tax and invoice rules, even without payments | TBD (Q-014) |
| Monitoring/log drain | Production observability beyond platform defaults | TBD (Operations) |

No other external integration is approved for v1.

---

## 8. Open questions

The following questions are unresolved. **Do not invent answers.** An answer becomes a documented decision or assumption before implementation.

| ID | Question | Why it matters | Owner | Blocking | Status |
|---|---|---|---|---|---|
| Q-001 | What are the cancellation rules: who may cancel, cut-off, partial cancellation, fees, no-show handling? | Cancellation flow, authorization, UI copy, audit | Product | Yes (FR-007) | Open |
| Q-002 | What is the coach/seat/berth layout: coach count, seat types, numbering, classes, restrictions? | Seat map, inventory model, staff console, booking | Product/Operations | Yes (FR-003, FR-005) | Open |
| Q-003 | Does “100 seats per train” apply per physical train, schedule, or departure? | Inventory modeling, capacity validation | Product | Yes (FR-005) | Open |
| Q-004 | What is the fare model: per route/class/age, discounts, taxes, rounding, invoice content? | Booking totals, display, reporting, money handling | Product/Finance | Yes (FR-003, FR-004, FR-006) | Open |
| Q-005 | What is the schedule/trip model: routes, stops, departure/arrival, recurrence, service calendars? | Search, inventory, staff console | Product/Operations | Yes (FR-003, FR-004) | Open |
| Q-006 | What is the booking reference format and ticket content? | Confirmation, support, uniqueness, security | Product | Yes (FR-006) | Open |
| Q-007 | Which passenger fields are required (name, age/DOB, gender, ID, contact)? What validation and identity rules apply? | Forms, PII, seat rules, privacy | Product/Legal | Yes (FR-006) | Open |
| Q-008 | Which notification channels, provider, templates, triggers, retry policy, and unsubscribe behavior apply? | Notifications implementation and vendor contract | Product/Operations | Yes (FR-008) | Open |
| Q-009 | Which UI languages are required (Bengali, English, both)? What is the default? | Localization, UI copy, accessibility | Product | Yes (FR-001, all UI) | Open |
| Q-010 | Which reporting KPIs, filters, date ranges, exports, and retention apply? | Reporting design and query load | Operations | No for booking; yes for FR-009 | Open |
| Q-011 | Is there a booking hold/expiry period? If yes, how long and what happens on expiry? | Inventory contention, UX, background jobs | Product | Yes (FR-006) | Open |
| Q-012 | What is the final operator/admin permission matrix and approval flow? | RBAC, staff console, audit | Operations | Yes (FR-002, FR-003, FR-007, FR-011) | Open |
| Q-013 | What are the data retention, privacy notice, consent, deletion, and audit-retention rules? | Legal compliance, storage, deletion workflows | Legal/Product | Yes before launch | Open |
| Q-014 | Are taxes, invoices, or receipts required even though there is no online payment? | Booking document, reporting, finance | Finance/Legal | No for booking; before launch | Open |
| Q-015 | Is WCAG 2.1 AA the required accessibility target? Is an external audit required? | UI acceptance, launch readiness | Product | No for design; before launch | Open |
| Q-016 | Is real-time seat availability required, or is request-time revalidation acceptable? | UX expectations, architecture, serverless limits | Product/Architecture | Yes for search/seat UI | Open |
| Q-017 | When is multi-operator support expected, and what isolation/onboarding requirements apply? | Tenancy depth, roadmap | Business | No for v1 | Open |
| Q-018 | Are email verification, password reset, and MFA for privileged roles required in v1? | Auth flow, email provider, security | Product/Security | Yes (FR-001, FR-011) | Open |
| Q-019 | What happens to existing confirmed bookings if staff cancels or reschedules a `bookable` trip? | Trip disruption flow, bulk cancellation, notifications | Product/Operations | Yes (FR-003, FR-007) | Open |

### Question handling

- “Blocking” means the dependent feature cannot be implemented correctly without an answer.
- An unanswered blocking question stops that feature, not the entire project.
- When answered, update this table, the affected requirements, and any ADR.
- Record assumptions explicitly; do not silently convert an assumption into a requirement.

---

## 9. Change control

1. New capability → update scope, requirements, and roadmap; obtain project-owner approval.
2. New business rule → resolve the relevant open question; update requirements and acceptance criteria.
3. Architectural impact → create an ADR.
4. Security impact → review against the security document.
5. Data impact → define indexes, migration, retention, and rollback.
6. Update the documentation in the same change as the implementation.

---

## 10. Approval

This scope is approved when:

- The in-scope and out-of-scope lists are confirmed.
- The resolved decisions are confirmed.
- The provisional role matrix is accepted or replaced.
- Blocking questions are answered or explicitly deferred with risk acceptance.
- The project owner authorizes Phase 1.
