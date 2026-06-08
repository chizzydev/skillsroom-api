# Open Risks

Last updated: 2026-05-31

## V3 Product Recovery

The current implementation has strong pieces, but it is not closed-beta ready as a full product. The API must now support the V3 recovery track instead of moving straight to a launch-check phase.

Required before closed beta:

- owned auth like Decide
- session revocation
- production-safe account roles
- moderation enforcement across sensitive flows
- room hold enforcement across result/settlement decisions
- cleaner API error contracts for resilient web states

## Payment Classification

Manual transfers reduce provider dependency, but they do not remove banking, legal, or compliance risk.

## Dispute Load

The product can become operationally expensive if disputes are frequent. Phase 7 and Phase 9 must track dispute rate and repeat offenders.

## Fraud And Collusion

Win trading, fake proofs, duplicate accounts, and shared payment details must become first-class risk signals.

## Auth Integration Details

Phase 1 supported Decide-style HMAC tokens and JWT tokens, but V3 changed the primary direction: Skill Rooms now owns auth using an internal account/session model similar to Decide.

Implemented in V3 Phase 2:

- account registration
- login
- access-token issuing
- refresh-token rotation
- hashed refresh tokens
- session revocation
- password reset

Still required:

- owner/admin/support/moderator/player role handling
- user status source of truth
- duplicate-device strategy
- admin step-up tied to authenticated sessions

Generic JWT public keys should remain optional future integration support, not the default path.

## Profile Verification

Phase 4 stores COD Mobile handles and marks them `pending`. A later admin workflow must define how handles become `verified`, when they should be rejected, and how duplicate or suspicious handles are flagged.

## Funding Boundary

Phase 6 records and approves manual funding, but it does not yet reconcile against a real bank statement or webhook. Operators must confirm the transfer externally before approval.

## Ledger Coverage

Manual funding approvals, settlement reservation, payout completion, refund reservation, and refund completion are ledgered. Reversal entries are still future work.

## Evidence Storage

Phase 7 stores evidence links and note metadata, but it does not yet upload files directly. Before real public usage, evidence storage needs signed upload URLs, retention rules, file size/type limits, malware scanning, and private access controls.

## Result Review Operations

Admin review can move rooms to `settlement_pending`, `disputed`, or `voided`. Phase 8 adds settlement and refund execution, but operators still need stronger reconciliation tooling.

## Manual Payout Reconciliation

Phase 8 records payout and refund references, but it still trusts the operator to confirm the actual bank/app transfer. A later reconciliation workflow should compare platform records with bank statements or provider exports.

## Partial Refund Completion

Refund rows complete one participant at a time. Operations must watch for rooms where only one refund has been completed.

## Moderation Enforcement

Tournament registration, check-in, entry funding, sponsor contributions, and host grants now enforce moderation-status restrictions. Room-level non-tournament flows should still be reviewed for complete restricted/suspended/banned enforcement before broad launch.

## Room Hold Enforcement

Phase 9 creates room holds, but settlement/result flows still need hard checks against active room holds before public launch.

## External Notification Channels

Phase 10 stores preferences for email and SMS, but only in-app notifications are implemented. External channels need provider selection, consent handling, templates, retry policy, and unsubscribe controls.

## Invite Acceptance Flow

Invite acceptance records the response and notifies the inviter. It does not yet auto-join the invited player into the room; users still need the room flow to join.

## Tournament Closed Beta Operations

Tournament operating policy now lives in `docs/tournament-closed-beta-runbook.md`. The remaining risk is execution discipline: operators must actually follow the funding, incident, reconciliation, and go/no-go checklist before running real sponsored or paid events.
