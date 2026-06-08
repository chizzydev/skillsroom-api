# Closed Beta Tournament Launch Checklist

Last updated: 2026-06-01

Phase T43 is the API launch packet for running a real Skill Rooms tournament in closed beta. It assumes T42 operator QA has passed and focuses on database, service, money, and incident readiness before registration opens.

## Automated Checks

Run from `C:\Users\HP\skill-rooms-api`:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm run tournament:operator-qa
npm run tournament:launch-checklist
```

## Product/Ops Sign-Off

Confirm:

- tournament owner is named
- support owner is named
- selected game and ruleset are active
- format-specific settings are final
- registration open/close and start times are correct
- status transitions are deliberate and auditable
- state events show the operator reason for launch-critical changes

## Risk/Evidence Sign-Off

Confirm:

- evidence audit endpoint is available
- evidence retention audit fields are accepted
- legal hold audit events are accepted
- export and chain-of-custody audit events are accepted
- quarantine, restore, deletion request, deletion approval, deletion rejection, and deleted audit events are accepted
- moderation blocks are active for restricted, suspended, and banned accounts
- watchlisted users remain visible for review before seeding

## Money/Reconciliation Sign-Off

External payment automation remains disabled for closed beta.

Confirm:

- manual reconciliation owner is named
- fee mode and entry fee are correct
- sponsor/platform contributions match external commitments
- prize distribution is correct
- commission ledger entries are expected and reviewed
- payout/refund reservation is blocked until disputes and money exposure are resolved
- no payout/refund is completed without an external reference

## Technical Sign-Off

Confirm:

- tournament schema migrations through security hardening are applied
- `npm run db:migrate` succeeds
- `npm run db:verify` confirms tournament schema migrations and tables
- API `launch:check` succeeds
- API `tournament:operator-qa` returns `ready`
- API and web origins point at the intended closed-beta environment
- rollback owner and database backup point are known before opening registration

## Go/No-Go Decision

Go only when:

- Product/Ops sign-off is complete
- Risk/Evidence sign-off is complete
- Money/Reconciliation sign-off is complete
- Technical sign-off is complete
- the launch tournament has an operator owner and support owner
- known closed-beta limits are accepted

No-go when:

- any automated check fails
- database migration or verification fails
- tournament schema migrations are missing
- admin/operator access is broken
- result, settlement, or refund route checks fail
- proof review is ambiguous
- payout/refund totals do not match expected allocations
- unresolved disputes exist
- rollback owner is unknown

## Incident Launch Protocol

If a launch incident occurs:

1. Stop advancing tournament state.
2. Preserve evidence and linked room history.
3. Record a risk flag, moderation action, state event, or result-review decision.
4. Block payout/refund reservation until money exposure is understood.
5. Notify affected players in-app when the operator decision is final.
6. Record the incident in the tournament reconciliation note.

## Launch-Day Watch

Monitor:

- registration attempts and duplicate-entry blocks
- contribution queue and duplicate funding proofs
- check-in activity
- seeding and structure generation events
- match-room linkage
- result review and dispute volume
- evidence audit volume
- settlement/refund reservation
- commission ledger entries

## Live Dry Run

Before a real player-facing closed-beta tournament, complete:

- `C:\Users\HP\skill-rooms-api\docs\tournament-live-closed-beta-dry-run.md`

Run:

```bash
npm run tournament:dry-run-check
```

The expected automated verdict is `ready_for_manual_rehearsal` until the dry run has been performed against the intended closed-beta database.
