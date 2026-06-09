# Tournament Closed Beta Runbook

Last updated: 2026-06-01

This runbook is the operating checklist for Skill Rooms tournaments during closed beta. It assumes tournament payment automation is still manual/semi-manual, while tournament state, audit, ledger, results, notifications, and admin review are handled by the platform.

## Operating Principle

Do not treat tournament operations as a casual bracket. Every tournament must have:

- a named operator owner
- clear entry/funding rules
- a visible lifecycle state
- reviewed money proofs
- reviewed match results
- auditable disputes, forfeits, no-shows, and DQs
- prize/refund reservation records before manual payout
- reconciliation notes after payout or refund execution

## Required Pre-Event Checks

Run before publishing or opening registration:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm run tournament:operator-qa
```

Confirm in admin tournament ops:

- Tournament title, game, ruleset, format, scoring mode, and fee mode are correct.
- Registration open/close and start times are correct.
- Prize pool fields match sponsor/platform promises.
- Commission basis points are intentional.
- Prize distribution is correct.
- Entry limits and team size limits are correct.
- Sponsor/creator hosts have tournament-scoped permissions only.
- External payment automation is not implied in copy or operator notes.

## Lifecycle Runbook

### Draft

Use for configuration only.

Required:

- verify game/ruleset
- verify format-specific settings
- verify entry fee and prize pool
- verify public copy
- verify sponsor label and sponsor URL if present

Do not:

- accept entries
- ask users to pay
- generate structure
- reserve settlement

### Published

Use when public visibility is allowed but registration is not open.

Required:

- confirm tournament appears on the public tournament board
- confirm public detail page shows correct rules and schedule
- confirm admin command center can load the tournament

### Registration Open

Use when players can register.

Required:

- monitor entrant count and waitlist count
- monitor funding queue for paid/hybrid events
- reject duplicate, unclear, underpaid, overpaid, or unverifiable funding proofs
- watch for repeated failed proof attempts or suspicious entrant patterns

Abuse checks:

- restricted, suspended, and banned accounts are blocked from registration, check-in, and entry funding
- watchlisted accounts are logged and should be reviewed before seeding if needed
- duplicate active entries are blocked by service checks and database indexes
- duplicate active participant-entry funding proofs are blocked

### Registration Locked

Use after registration closes and before seeding.

Required:

- confirm expected entrants are present
- confirm paid/hybrid entries have approved funding before check-in
- confirm suspicious entries are handled before seeding
- resolve obvious duplicate-account or payment-reference issues

### Seeding

Required:

- use registration-order, random, reputation, or manual seeding deliberately
- manual seed order must include every eligible checked-in or already-seeded entry exactly once
- confirm seed count meets tournament minimum
- record operator reason for seeding

Do not:

- seed waitlisted entries
- seed unpaid entries in paid/hybrid events
- seed entries under active disqualification/restriction

### In Progress

Required:

- generate structure only after seeding
- verify stages, rounds, matches, sides, byes, standings, and bracket metadata
- link match rooms for eligible head-to-head matches
- monitor player match check-ins
- review evidence and result claims
- record disputes, no-shows, forfeits, DQs, and voids through tournament result review

### Under Review Or Disputed

Required:

- keep settlement blocked until review is resolved
- compare result evidence, linked room state, participant notes, and audit history
- prefer explicit result-review decisions over ad hoc state changes
- document reason and supporting metadata

Decision examples:

- `confirm_score`: evidence is sufficient and winner is clear
- `mark_disputed`: evidence conflicts or needs more operator review
- `void_match`: match should not affect standings
- `forfeit_entry`: entrant forfeited
- `no_show_entry`: entrant failed attendance/check-in obligations
- `disqualify_entry`: entrant violated rules or moderation policy

### Settlement Pending

Required before reserving settlement:

- tournament status is settlement-ready
- no unresolved disputes remain
- standings and prize allocations match the published prize rule
- sponsor/platform/entry funding totals are reconciled
- operator confirms gross prize pool and commission

### Completed

Required:

- prize payouts are queued or completed manually
- refunds are queued or completed manually when applicable
- ledger entries exist for payout/refund/commission reservations
- external transfer references are stored after manual execution
- tournament history contains settlement/refund events

## Manual Money Reconciliation

For every paid, hybrid, sponsored, or platform-funded tournament, maintain a reconciliation note outside provider automation until Kora/bank integration is confirmed.

Minimum reconciliation fields:

- tournament ID
- tournament title
- currency
- funding source
- expected amount
- approved contribution IDs
- bank/app reference
- sender or sponsor name
- timestamp confirmed externally
- operator who confirmed
- discrepancy notes

Operator rules:

- Never approve proof from screenshot alone.
- Confirm amount, sender, reference, and timestamp from bank/app records.
- Reject proofs that are cropped, reused, unclear, mismatched, duplicated, underpaid, or overpaid.
- Do not queue payouts when the prize pool is not reconciled.
- Do not mark refunds complete without an external reference.

## Incident Checklist

Use a risk/moderation action when any of these occur:

- duplicate account suspicion
- repeated failed funding proof
- reused payment reference
- conflicting score evidence
- no-show pattern
- collusion or win-trading suspicion
- abusive chat or threats
- sponsor contribution dispute
- operator mistake in seeding, result review, settlement, or refund

For severe incidents:

1. Stop further state advancement.
2. Put affected rooms or users into moderation review.
3. Preserve evidence links and notes.
4. Record risk flags or moderation actions.
5. Notify affected players through in-app notification if needed.
6. Resolve money exposure before settlement.
7. Add a tournament state event or result-review decision with a clear reason.

## Reconciliation Checklist

Before closing a tournament:

- All approved funding contributions are visible.
- Total approved prize funding equals expected prize pool or discrepancy is documented.
- Participant entry fees are either applied to prize pool, refunded, or documented.
- Prize allocations match the published payout rule.
- Payout queue has the expected number of payout rows.
- Refund queue has the expected number of refund rows.
- Commission ledger entry is created where applicable.
- No duplicate external references are accepted knowingly.
- No settlement/refund row is left half-complete without an operator note.

## Closed Beta Go/No-Go

Go when:

- verification commands pass
- API and web tournament operator QA checks pass with zero failures
- tournament board loads
- tournament detail loads
- admin command center loads
- at least one operator has tested create, publish, registration, check-in, seeding, structure generation, result review, settlement reservation, and refund reservation
- money operations are manually reconciled
- support owner is assigned for the event

No-go when:

- migrations fail
- launch checks fail
- tournament pages show runtime errors
- admin cannot access tournament ops
- funding proof review is ambiguous
- unresolved disputes exist
- payout/refund totals do not match allocations
- no operator is assigned

## Known Closed Beta Limits

- External payments are not automated.
- Email/SMS notifications are not active; tournament notifications are in-app.
- Evidence upload is hardened behind app-hosted storage, context-aware access control, audit trail, retention, legal hold, export, custody review, quarantine, deletion approval, and provider migration readiness. The active closed-beta storage provider remains local.
- Manual reconciliation remains operator-owned.
- Browser QA should be repeated after major UI changes and before any real sponsored event.

## End-To-End Operator QA Gate

Run from `C:\Users\HP\skill-rooms-api`:

```bash
npm run tournament:operator-qa
```

Run from `C:\Users\HP\skill-rooms-web`:

```bash
npm run tournament:operator-qa
npm run tournament:launch-checklist
```

The API gate verifies the schema, routes, controllers, services, and validators that power the operator lifecycle. The web gate verifies the public board, tournament detail, admin command center, linked match workspace, funding/result/settlement/risk/notification screens, admin actions, player actions, and evidence readiness.

Web should return `ready` for public launch. Any `ready_with_warnings` evidence-provider result is acceptable only for localhost development or controlled provider-migration rehearsals, never as the public closed-beta baseline.

The final launch checklist source is:

- `C:\Users\HP\skill-rooms-api\docs\tournament-closed-beta-launch-checklist.md`
- `C:\Users\HP\skill-rooms-web\docs\tournament-closed-beta-launch-checklist.md`
