# Skillsroom API

Backend service for Skillsroom: competitive gaming rooms, evidence review, ledger entries, settlement workflows, and admin operations.

## Phase 0 Commands

```bash
npm install
npm run typecheck
npm test
npm run launch:check
```

## Structure

- `src/config`: environment, database, security policy.
- `src/middleware`: request lifecycle, auth gates, validation, errors.
- `src/routes`: HTTP route registration.
- `src/controllers`: request handlers.
- `src/services`: domain logic and state machines.
- `src/db`: migrations, query modules, seed data.
- `src/workers`: launch and operational checks.
- `docs`: architecture, implementation status, runbooks, risks.

## Optional Email Delivery

- In-app notifications are the primary channel.
- Resend-backed notification email delivery becomes available when `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are set.
- For production, use a verified sender such as `notifications@skillsroom.xyz` and a monitored reply-to such as `support@skillsroom.xyz`.

## Phase 0 Status

See `docs/implementation-status.md`.
