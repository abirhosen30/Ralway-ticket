# Vision and Objectives

> **Status:** Draft for approval · **Owner:** Product/Architecture · **Last updated:** 2026-12-11

---

## 1. Purpose

This document explains why the Railway Ticket Booking System exists, who it serves, what success looks like, and which constraints shape the design. It is the anchor for scope and architecture decisions.

---

## 2. Context

The project is a greenfield web platform for a **single railway operator in Bangladesh**, with a data model and access-control design that can later support multiple operators.

The first release focuses on the passenger booking journey and the operational tools needed to run it:

- Passengers search scheduled trains, choose a seat or berth, book, and cancel.
- Railway staff manage the network, schedules, fares, bookings, and reporting.
- Administrators manage users, roles, operators, and audit access.

The platform does **not** process payments or monetary refunds in v1. This is a deliberate scope decision, not an oversight.

---

## 3. Problem statement

Booking rail travel involves multiple concerns that must stay consistent:

- **Inventory:** a finite set of seats per train, which must not be sold twice.
- **Schedule complexity:** stations, routes, stops, dates, and departure times.
- **Passenger identity:** accounts, profiles, and booking history.
- **Operational control:** staff need to define and maintain the network and schedules.
- **Oversight:** administrators need controlled access and an audit trail.
- **Trust:** passengers need clear confirmation, reliable cancellation, and timely communication.

A demo-quality application can ignore concurrency, authorization, auditability, and operations. This project explicitly does not. The system must behave correctly under concurrent booking attempts and must remain operable in production.

---

## 4. Vision statement

> **Make railway seat booking simple and trustworthy for passengers, and operationally reliable for railway staff — with correct inventory, clear accountability, and room to grow.**

---

## 5. Personas

### 5.1 Passenger

A member of the public who wants to travel by train.

Needs:

- Find a suitable train by origin, destination, and date.
- Understand available seats/berths and fares.
- Book with confidence and receive a clear confirmation.
- View booking history and cancel when permitted.
- Manage their account and profile.

Pain points to avoid:

- Being shown a seat that is no longer available.
- Unclear booking status or confirmation.
- Losing access to a booking after account or session issues.
- Confusing or inaccessible seat-selection UI.

### 5.2 Operator staff

An employee of the railway operator who maintains the service and supports passengers.

Needs:

- Maintain stations, routes, trains, coaches, seats, schedules, and fares.
- See and manage bookings within their operator's scope.
- Produce operational reports on bookings, occupancy, and cancellations.
- Act without seeing another operator's data (future-proofing).

Pain points to avoid:

- Manual data entry errors that create invalid schedules or duplicate seats.
- Unclear permissions or accidental destructive changes.
- Reports that are slow, inconsistent, or leak cross-operator data.

### 5.3 Administrator

A platform-level operator with broad access and oversight responsibility.

Needs:

- Manage users, roles, and operators.
- Investigate issues through audit records.
- Configure platform-level settings.
- Ensure least privilege and accountability.

Pain points to avoid:

- Shared or ambiguous admin accounts.
- Missing audit trails.
- Irreversible destructive actions.

---

## 6. Objectives

### 6.1 Passenger objectives

1. Allow a passenger to search scheduled trips by origin, destination, and date.
2. Show available seats/berths and the applicable fare (once fare rules are defined).
3. Allow seat/berth selection from the trip's available inventory.
4. Create a booking atomically, with a unique booking reference.
5. Allow an authorized passenger to cancel a booking and release its seats, without a monetary refund in v1.
6. Provide account registration, login, profile management, and booking history.
7. Send transactional notifications for booking and cancellation events (channel/provider TBD).
8. Provide an accessible, responsive web experience.

### 6.2 Operational objectives

1. Allow staff to define and maintain the catalog: stations, routes, stops, trains, coaches, seats, and fares.
2. Allow staff to define scheduled trips and make them bookable.
3. Allow staff to view and manage bookings within their operator scope.
4. Provide operational reporting on bookings, occupancy, and cancellations.
5. Record privileged actions in an immutable audit trail.
6. Enforce role-based and operator-scoped access on every request.

### 6.3 Technical objectives

1. Prevent double booking under concurrent requests through database transactions and uniqueness constraints.
2. Keep domain modules independent, testable, and free of framework coupling in the domain layer.
3. Provide a versioned REST API with an OpenAPI contract.
4. Use a single TypeScript stack across API and web.
5. Deploy web and API on Vercel with MongoDB Atlas in v1, while keeping the domain portable.
6. Provide structured logs, health checks, metrics, and alerting sufficient for production operation.
7. Make security, privacy, and auditability first-class concerns.
8. Keep the single-operator model operator-ready without prematurely building a marketplace.

---

## 7. Guiding principles

1. **Correctness over convenience.** A booking is a commitment; inventory integrity is non-negotiable.
2. **No invented rules.** Business policy comes from the product owner and is documented before implementation.
3. **Explicit boundaries.** Modules own their data and expose narrow interfaces.
4. **Secure by default.** Deny by default, validate everything, and grant the minimum access required.
5. **Document decisions.** Accepted choices are recorded as ADRs, not tribal knowledge.
6. **Design for the next operator.** Include `operatorId` and scoped access paths from day one.
7. **Operate what you build.** Deployment, observability, backup, and recovery are part of the feature.
8. **Prefer reversible steps.** Small increments, backward-compatible data changes, and clear rollback paths.
9. **Accessibility is part of quality.** The passenger journey must work for keyboard and assistive-technology users.
10. **Measure before optimizing.** Set targets, observe real behavior, and avoid premature complexity.

---

## 8. Success measures

Targets are **proposed** and require project-owner approval. They are intentionally not invented as contractual SLAs.

| ID | Measure | Proposed direction | Status |
|---|---|---|---|
| SM-001 | Booking integrity | Zero confirmed double allocations in concurrency tests and production monitoring | Proposed |
| SM-002 | Booking completion | A passenger can complete search → seat selection → confirmation without staff assistance | Proposed |
| SM-003 | Cancellation | An authorized cancellation releases seats and is visible in booking history and audit | Proposed |
| SM-004 | Search performance | p95 search response within an agreed threshold under expected load | Target TBD |
| SM-005 | Booking performance | p95 booking response within an agreed threshold under expected load | Target TBD |
| SM-006 | Availability | Monthly availability target agreed with the business | Target TBD |
| SM-007 | Security | No critical or high findings open at launch; authorization tests pass for every role/endpoint pair | Proposed |
| SM-008 | Accessibility | WCAG 2.1 AA for the passenger journey | Proposed |
| SM-009 | Operability | Health checks, logs, metrics, alerts, and restore drill completed before launch | Proposed |
| SM-010 | Adoption | Passenger and staff adoption targets defined by the business | Target TBD |

---

## 9. Constraints

| Constraint | Implication |
|---|---|
| Single operator in v1 | Data model still carries `operatorId`; staff access is operator-scoped. |
| Bangladesh market | BDT currency, Asia/Dhaka timezone, local legal/privacy review required, UI languages TBD. |
| No online payments or refunds in v1 | No payment gateway, card data, or refund workflow. Cancellation only releases seats. |
| 100 seats per train in v1 | Capacity is modeled as data; exact semantics and layout are open questions (Q-002, Q-003). |
| Vercel + MongoDB Atlas | Serverless constraints: stateless functions, connection reuse, no long-running work, no WebSockets. |
| Small initial team | Favor a modular monolith, strong conventions, and automation over distributed-system complexity. |
| Business rules are incomplete | Blocking questions must be answered before the dependent features are built. |

---

## 10. Stakeholders

| Stakeholder | Interest | Owner |
|---|---|---|
| Project owner | Scope, priorities, business rules, approvals | TBD |
| Product owner | Requirements, acceptance criteria, open questions | TBD |
| Railway operations | Catalog, schedules, fares, booking operations | TBD |
| Engineering | Architecture, implementation, quality | TBD |
| Security | Threat model, controls, review | TBD |
| Legal/compliance | Privacy, retention, consumer rules, tax | TBD |
| Passengers | Usability, accessibility, trust | TBD |

Named ownership must be assigned before Phase 1.

---

## 11. Non-goals for v1

- Online payment processing or monetary refunds.
- Multi-operator marketplace, onboarding, or cross-operator search.
- Native iOS/Android applications.
- Loyalty, promotions, or marketing automation.
- Real-time seat push (the v1 deployment target does not support WebSockets directly).
- Any feature not listed in [V1 Scope and Requirements](scope-v1.md).

---

## 12. Approval

This vision is approved when the project owner confirms:

- The problem statement and personas.
- The v1 objectives and non-goals.
- The proposed success measures or their replacements.
- The constraints, especially the no-payments and Vercel/Atlas decisions.

Until then, this document remains **Draft**.
