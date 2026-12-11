# ADR-0001: V1 scope, Bangladesh market, and no payments

> **Status:** Accepted · **Date:** 2026-12-11 · **Owner:** Product / Architecture

## Context
The initial product discovery contained conflicting signals around online payments and market specifics ([scope-v1.md](../product/scope-v1.md#11-conflict-resolution-log)). To ship a reliable v1 without PCI/gateway complexity or unapproved regulatory assumptions, the v1 boundary must be explicit.

## Decision
1. **Single market (Bangladesh):** Currency is **BDT**; display and schedule timezone is **Asia/Dhaka** (UTC+6). UI languages remain open (`Q-009`).
2. **No online payments or refunds in v1:** Bookings are confirmed without payment gateway integration, card data collection, or financial reconciliation. Cancellation releases seats only.
3. **No invented business rules:** Unspecified domain policies (cancellation rules, fare models, coach layouts, notification providers, retention) are tracked as `Q-001`–`Q-018` and must not be hardcoded or guessed.

## Alternatives considered
- **Integrate a local payment gateway in v1:** Rejected to avoid payment reconciliation, chargeback handling, and gateway compliance scope before core booking integrity is proven.
- **Hardcode placeholder business rules:** Rejected because guessed cancellation/fare policies cause costly rework and risk misrepresenting operational rules.

## Consequences
- No payment module, card fields, or refund workflow may be created in v1.
- Cancellation responses must explicitly communicate that no monetary refund is issued (`FR-007`).
- Implementing features gated by `Q-001`–`Q-018` waits on project-owner answers.

## Open dependencies / follow-ups
- `Q-001` (cancellation policy), `Q-004` (fare model), `Q-009` (UI languages), `Q-013` (legal/privacy retention), `Q-014` (tax/invoice rules).
