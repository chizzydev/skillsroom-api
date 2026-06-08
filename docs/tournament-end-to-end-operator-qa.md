# Tournament End-To-End Operator QA

Last updated: 2026-06-01

Phase T42 adds the API-owned operator QA gate for closed-beta tournament readiness. It checks that the tournament service still exposes the complete operator lifecycle across schema, routes, controllers, services, and validators.

## Automated Gate

Run from `C:\Users\HP\skill-rooms-api`:

```bash
npm run tournament:operator-qa
```

The gate is non-mutating. It verifies:

- tournament schema migrations from the domain foundation through security hardening
- public/admin tournament route surface
- controller workflows
- service workflows for all tournament formats
- validators for player, money, admin, host, result, settlement, and refund mutations

Expected verdict:

- `ready`
- failed checks must be `0`

## API Surface Covered

The automated check covers:

- `GET /tournaments`
- `POST /tournaments`
- `GET /tournaments/:id`
- `POST /tournaments/:id/register`
- `POST /tournaments/:id/check-in`
- `POST /tournaments/:id/contributions`
- `POST /tournaments/:id/seeding`
- `POST /tournaments/:id/structure`
- `POST /tournaments/:id/match-rooms`
- `POST /tournaments/:id/cumulative-scores`
- `POST /tournaments/:id/matches/:matchId/result-review`
- `POST /tournaments/:id/settlement`
- `POST /tournaments/:id/refunds`
- `GET /tournaments/:id/hosts`
- `POST /tournaments/:id/hosts`
- `PATCH /tournaments/:id/host-event`
- `GET /tournaments/admin/contributions`
- `POST /tournaments/admin/contributions/:id/review`

## Manual API Readiness Notes

Before a real tournament, operators should still run:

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

The operator QA gate does not replace live browser QA, manual money reconciliation, or incident-review judgment. It is the API contract alarm that tells us whether the tournament operating surface still exists and is wired.

## Related Docs

- `C:\Users\HP\skill-rooms-api\docs\tournament-closed-beta-runbook.md`
- `C:\Users\HP\skill-rooms-web\docs\tournament-end-to-end-operator-qa.md`
- `C:\Users\HP\skill-rooms-api\docs\tournament-closed-beta-launch-checklist.md`
