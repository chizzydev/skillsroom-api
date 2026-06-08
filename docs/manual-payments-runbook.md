# Manual Payments Runbook

V1 starts with manual or semi-manual bank transfers. This is a controlled beta choice, not a low-quality implementation.

## Intended Flow

1. Player joins match.
2. API creates manual payment instruction.
3. Player transfers the exact amount with the generated reference.
4. Player submits proof/reference.
5. Admin confirms credit in bank alert or statement.
6. Admin approves payment after step-up.
7. API creates ledger entries and marks participant funded.

## Admin Rules

- Never approve payment from screenshot alone.
- Confirm amount, sender, reference, and timestamp.
- Reject overpaid, underpaid, duplicate, or unclear transfers until reconciled.
- Every approval or rejection must write audit events.

## Upgrade Path

Future providers should plug into a reconciliation adapter:

- virtual account created
- transfer webhook received
- idempotency key checked
- ledger entries posted
- participant funding state updated
