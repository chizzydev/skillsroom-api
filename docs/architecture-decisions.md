# Architecture Decisions

## ADR-001: Split Web And API

Decision: use `skill-rooms-web` for user/admin interfaces and `skill-rooms-api` for domain authority.

Why:

- Match state, evidence, ledger, settlement, and dispute workflows need one backend authority.
- Future payment providers will require webhooks, idempotency, reconciliation, and background processing.
- The API can borrow proven structure from `decide-api`.
- The web app can stay focused on UX and admin operations.

## ADR-002: Server-Owned Match State

Decision: clients never directly set final match status. Clients request actions; the API validates and applies transitions.

Why:

- Prevents skipped states.
- Preserves auditability.
- Keeps disputes and settlement predictable.

## ADR-003: Append-Only Money Records

Decision: ledger entries will be append-only. Corrections are reversal entries.

Why:

- Manual payment beta still involves real funds.
- Admin mistakes must be traceable.
- Future reconciliation depends on immutable history.

## ADR-004: Payment Provider As Adapter

Decision: manual payment flow is V1, but payment code must sit behind a provider/reconciliation interface.

Why:

- It keeps Kora, OPay, bank APIs, virtual accounts, and manual transfer flows swappable later.
- It prevents payment assumptions from leaking through the product.

## ADR-005: Tournament Engine As Product Pillar

Decision: tournament support is modeled as a first-class domain with its own lifecycle, entries, stages, rounds, matches, standings, and prize allocations.

Why:

- Skill Rooms must support 1v1 rooms, team events, elimination brackets, groups, Swiss, leagues, free entries, paid entries, and sponsored prize pools.
- Bracket-only modeling would make disputes, evidence, settlement, refunds, and admin review harder to scale.
- Tournament matches can link to existing match rooms, preserving the mature funding/evidence/result/settlement workflows already built.
- Payment automation can remain adapter-based while tournament money obligations are still auditable from day one.
- V1 implementation may be sequenced, but the schema must already represent advanced formats, cumulative scoring, hybrid prize pools, and configurable prize distributions.
