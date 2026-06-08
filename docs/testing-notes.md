# Testing Notes

## Phase 0 Tests

- `src/services/matchStateMachine.test.ts` verifies basic transition rules.

## Required Before Phase Completion

```bash
npm run typecheck
npm test
npm run launch:check
```

## Phase 1 Tests

- `src/services/devAuthTokenService.test.ts`
- `src/services/adminStepUpService.test.ts`

## Phase 2 Tests

- `src/validators/matchRoomValidator.test.ts`
- Existing `src/services/matchStateMachine.test.ts` still protects valid/invalid transitions.

## Phase 4 Tests

- `src/validators/profileValidator.test.ts`

## Phase 5 Tests

- `src/validators/matchRoomValidator.test.ts` now covers join-code normalization.
- Existing match state machine tests still protect lifecycle transition rules.

## Phase 6 Tests

- `src/validators/fundingValidator.test.ts`
- Funding validator tests cover:
  - valid manual submission payload
  - rejecting zero/tiny amounts
  - requiring explicit approval/rejection decision

## Phase 2 Migration Verification

`npm run db:migrate` now runs the migration runner. On 2026-05-26 migrations were applied successfully against Supabase.

`npm run db:verify` confirms the required Phase 5 tables and seeded `cod-mobile` game exist.

Phase 6 migration verification:

- `npm run db:migrate` applied `004_manual_funding_and_ledger.sql`
- `npm run db:verify` confirmed:
  - `manual_funding_submissions`
  - `manual_funding_reviews`
  - `ledger_entries`

## Phase 7 Tests

- `src/validators/resultValidator.test.ts`
- Result validator tests cover:
  - valid result claim with screenshot evidence
  - media evidence requiring a URI
  - note-only dispute responses

Phase 7 migration verification:

- `npm run db:migrate` applied `005_evidence_and_result_review.sql`
- `npm run db:verify` confirmed:
  - `match_result_claims`
  - `match_evidence_items`
  - `match_result_responses`
  - `match_result_reviews`

## Phase 8 Tests

- `src/validators/settlementValidator.test.ts`
- Settlement validator tests cover:
  - settlement reservation request shape
  - payout reference minimum quality
  - refund reason minimum quality

Phase 8 migration verification:

- `npm run db:migrate` applied `006_settlement_and_refund_workflow.sql`
- `npm run db:verify` confirmed:
  - `match_settlements`
  - `match_payouts`
  - `match_refunds`

## Phase 9 Tests

- `src/validators/riskValidator.test.ts`
- Risk validator tests cover:
  - valid risk flag payload
  - moderation action target requirement
  - room hold reason minimum quality

Phase 9 migration verification:

- `npm run db:migrate` applied `007_admin_risk_and_moderation.sql`
- `npm run db:verify` confirmed:
  - `moderation_actions`
  - `room_moderation_holds`
  - `user_risk_flags`

## Phase 10 Tests

- `src/validators/communityValidator.test.ts`
- Community validator tests cover:
  - valid room invite payload
  - boolean notification preference coercion
  - invalid invite responses

Phase 10 migration verification:

- `npm run db:migrate` applied `008_notifications_and_community.sql`
- `npm run db:verify` confirmed:
  - `user_notifications`
  - `notification_preferences`
  - `room_invites`
  - `activity_feed_items`

## Future Test Areas

- Auth gates.
- Role gates.
- State transitions with persistence.
- Ledger invariants.
- Manual payment approval idempotency.
- Dispute resolution.
- Settlement and refund safety.
- Admin step-up enforcement.
