# Live Closed Beta Tournament Dry Run

Last updated: 2026-06-01

Phase T44 is the API-side live-style rehearsal packet. It confirms that the closed-beta database, service routes, money rules, evidence audit contract, and incident protocol are ready for a real operator dry run.

## Automated Packet Check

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
npm run tournament:dry-run-check
```

The dry-run check confirms that this packet exists and has API, money, and incident coverage. It returns `ready_for_manual_rehearsal` until operators complete the rehearsal against the intended closed-beta database.

## API Routes Exercised By The Dry Run

The browser-led rehearsal should exercise the API surface behind:

- `GET /tournaments`
- `POST /tournaments`
- `GET /tournaments/:id`
- `POST /tournaments/:id/register`
- `POST /tournaments/:id/check-in`
- `POST /tournaments/:id/contributions`
- `POST /tournaments/:id/seeding`
- `POST /tournaments/:id/structure`
- `POST /tournaments/:id/match-rooms`
- `POST /tournaments/:id/matches/:matchId/result-review`
- `POST /tournaments/:id/settlement`
- `POST /tournaments/:id/refunds`
- `GET /evidence/access-events`

## Database Readiness

Confirm before rehearsal:

- `npm run db:migrate` succeeds
- `npm run db:verify` succeeds
- tournament schema migrations through security hardening are applied
- seed data includes at least one active game and ruleset
- rollback owner is named
- database backup point is known before live-style mutation

## Money And Reconciliation Rehearsal

External payment automation remains disabled.

During the dry run, confirm:

- fee mode is intentional
- contribution review requires operator judgment
- manual reconciliation note is prepared
- commission ledger expectation is clear
- payout/refund reservation only happens after disputes and money exposure are resolved
- no payout/refund completion is treated as real without an external reference

## Evidence And Risk Rehearsal

Confirm:

- evidence audit events are accepted
- retention fields are accepted
- legal-hold events are accepted
- export and chain-of-custody events are accepted
- quarantine and deletion workflow events are accepted
- moderation blocks remain active for restricted, suspended, and banned users

## Incident Protocol

If anything breaks:

1. Stop advancing tournament state.
2. Preserve evidence and linked room history.
3. Record a risk flag, moderation action, state event, or result-review decision.
4. Block settlement and payout/refund reservation until the issue is understood.
5. Notify affected players only after the operator decision is clear.
6. Add the issue to the dry-run transcript.

## Dry-Run Transcript

Record:

- Date/time:
- Operator owner:
- Support owner:
- Tournament ID:
- Format:
- Fee mode:
- API environment:
- Database migration/verify result:
- Routes exercised:
- Result-review path tested:
- Settlement/refund path tested:
- Evidence audit path tested:
- Manual reconciliation notes:
- Defects Found:
- Rollback/Stop Notes:
- Decision: `pass`, `pass_with_followups`, or `No-go`

## Exit Criteria

The API side of the dry run passes only when:

- automated checks pass
- dry-run packet returns `ready_for_manual_rehearsal`
- manual rehearsal reaches registration, check-in, seeding, structure generation, match-room linkage, result review, and payout/refund gate
- manual reconciliation is documented
- no unresolved dispute or money exposure remains
- no launch-blocking API defect remains

No-go when:

- migrations fail
- database verification fails
- operator mutations fail unexpectedly
- result, settlement, or refund routes behave ambiguously
- evidence audit fails
- manual reconciliation cannot explain payout/refund totals
- rollback owner is unknown
