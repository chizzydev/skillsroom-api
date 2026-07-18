# Skill Rooms Product Language + Quality Standard

Updated: July 18, 2026

## Purpose

This document is the product standard to review before starting any new Skill Rooms feature batch. It keeps future work consistent with the platform we are building: a trust-first competitive gaming product for rooms, challenges, tournaments, clans, proof, reviews, and prizes.

The goal is to build each batch like real product work from day one. New features should not feel like placeholders, internal tools, or rough drafts that need repeated wording and UX cleanup later.

## Product Promise

Skill Rooms helps players and hosts run fair competitive gaming matches and tournaments with clear rules, proof, review, and prize handling.

Every new feature should support at least one of these outcomes:

- Players quickly understand what they can play now.
- Players trust who they are playing against.
- Hosts can run events without confusion.
- Admins can review money, proof, disputes, and safety issues clearly.
- Public pages show real activity without exaggerating results.
- The platform stays skill-based, evidence-led, and policy-safe.

## User-Facing Language

Use simple public words that normal players understand.

Preferred words:

- `room`
- `challenge`
- `match`
- `tournament`
- `event`
- `player`
- `host`
- `admin`
- `team`
- `clan`
- `entry`
- `prize`
- `proof`
- `review`
- `dispute`
- `winner`
- `refund`
- `payout`
- `wallet`
- `balance`
- `payment proof`
- `room code`
- `game handle`
- `check-in`
- `rules`
- `result`
- `status`

Use these words consistently across web, mobile, API responses that reach users, notifications, emails, public pages, and admin screens.

## Words To Avoid In User Interfaces

Do not expose internal engineering or accounting terms to normal users.

Avoid these words in player-facing UI:

- `ledger`
- `state machine`
- `domain event`
- `metadata`
- `provider adapter`
- `reconciliation adapter`
- `idempotency`
- `mutation`
- `transition`
- `source of truth`
- `settlement_pending`
- `awaiting_funding`
- `funding_review`
- `manual_funding_submission`
- `wallet_hold`
- `internal job`
- `audit event`

If the underlying system uses these names, translate them before showing them to users.

Examples:

- `awaiting_funding` becomes `Waiting for payment`.
- `funding_review` becomes `Payment under review`.
- `settlement_pending` becomes `Prize review ready`.
- `ledger entry` becomes `payment record` for admins and stays hidden from players.
- `metadata` becomes `details`.
- `transition failed` becomes `This room cannot move forward yet`.

## Admin Language

Admin screens can be more precise, but they should still be understandable.

Use:

- `payment record`
- `review note`
- `proof file`
- `decision`
- `reason`
- `player status`
- `room hold`
- `risk flag`
- `payout queue`
- `refund queue`
- `admin unlock`
- `review history`

Avoid making admins read raw database or code words unless the page is explicitly a developer-only diagnostic page.

## Money And Prize Language

Be careful and truthful with money wording.

Allowed before payment-provider automation is approved:

- `Prize reserved`
- `Prize queued`
- `Payout queued`
- `Refund queued`
- `Payment under review`
- `Payment approved`
- `Payment rejected`
- `Winner crowned`

Avoid until provider-approved reconciliation is live:

- `Paid out`
- `Withdrawn`
- `Instant payout`
- `Guaranteed earnings`
- `Cash received`
- `Automatic split payment`

Do not use casino or chance-based wording:

- `bet`
- `odds`
- `jackpot`
- `casino`
- `spin`
- `wager`
- `gamble`

Skill Rooms should describe paid play as skill-based matches, challenges, rooms, tournaments, entries, prizes, payouts, and refunds.

## UX Quality Rules

Each new user-facing feature should answer these questions without extra explanation:

- What is this?
- What can I do now?
- What happens next?
- What is waiting on me?
- What is waiting on another player?
- What is waiting on an admin?
- Is money involved?
- Is proof required?
- Can this affect my prize, refund, or account?

Use visible status labels, clear actions, and short help text where needed. Do not rely on hidden rules or vague button labels.

## Product Consistency Rules

New features should feel like they belong to the same product.

- Reuse existing page shells, panels, badges, tables, status panels, forms, and action patterns where they already fit.
- Keep room, tournament, proof, payment, and review wording consistent across pages.
- Prefer one clear primary action per panel.
- Keep public pages truthful and moderation-safe.
- Keep player flows short, especially on mobile.
- Keep admin flows explicit, audited, and hard to misuse.
- Do not create a new naming style when an existing product word already works.

## Engineering Quality Rules

New batches should preserve the current quality level or improve it.

- Keep server-owned decisions on the API.
- Keep money records auditable.
- Keep proof and review flows permission-aware.
- Keep public data derived from approved, moderation-safe records.
- Keep payment-provider automation behind clear boundaries until approved.
- Add tests for state changes, money-impacting flows, permission checks, and user-facing status mapping.
- Prefer real domain names over generic placeholders.
- Avoid short-term code paths that will be hard to remove later.

## Batch Workflow

Before coding a new batch:

1. Read this document.
2. Identify the public words the batch will introduce or reuse.
3. Identify any internal states that need user-facing labels.
4. Decide which surfaces are affected: player, host, admin, public, notification, mobile.
5. Define the quality gate before implementation starts.

During implementation:

1. Keep wording consistent across API payloads, web pages, mobile surfaces, and notifications.
2. Add status mapping helpers instead of repeating raw labels.
3. Keep admin-only details out of player/public screens.
4. Add tests where the feature changes trust, money, proof, disputes, or public results.

Before finishing:

1. Check the UI for raw internal words.
2. Check mobile and desktop wording fit.
3. Check empty, loading, error, and success states.
4. Run the relevant typecheck, lint, test, build, or smoke commands.
5. Update docs when a new product concept becomes permanent.

## Standing Product Direction

The next major product improvements should make Skill Rooms sharper, not busier.

Priority lanes:

- Help players find what to play now.
- Make challenge creation and acceptance clear.
- Make trust signals visible.
- Add repeat loops through ladders, missions, rankings, clans, and events.
- Improve host tools without overwhelming casual players.
- Prepare payment automation carefully without pretending it is already live.

Do not add features that make Skill Rooms feel like a casino, prediction market, generic chat app, or generic tournament bracket clone.
