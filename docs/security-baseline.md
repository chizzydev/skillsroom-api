# Security Baseline

Last updated: 2026-05-27

Phase 1 implements the first production-grade auth/security layer.

## V3 Auth Correction

The Phase 1 adapter was intentionally broad, but V3 changes the production direction. Skill Rooms should own auth using a Decide-style account/session model.

Generic JWT settings are optional future integration support only. They are not the default production setup.

## Required Controls

- Existing auth integration, not Supabase Auth.
- Bearer-token API auth.
- Role gates for player, moderator, admin, and owner.
- Disabled/locked users blocked at middleware level.
- Per-IP and per-user rate limits.
- Request IDs on every response.
- Centralized security event logging foundation.
- Admin step-up foundation for sensitive actions.
- Origin checks for browser-originated mutating admin operations.
- No secrets in logs.
- File upload validation before evidence storage.

## Sensitive Actions

These must require admin authorization, audit logs, and recent step-up:

- Manual payment approval or rejection.
- Winner approval.
- Settlement creation.
- Manual payout mark-as-paid.
- Refund, cancel, void.
- Dispute closure.
- Ban, lock, or risk override.

## Legacy Phase 1 Auth Adapter

`src/services/authAdapter.ts` supports:

- `AUTH_PROVIDER=dev`
- `AUTH_PROVIDER=decide-mobile`
- `AUTH_PROVIDER=jwt`

It returns:

```ts
{
  id: string;
  email?: string;
  role: "player" | "moderator" | "admin" | "owner";
  status: "active" | "locked" | "disabled";
}
```

For old Decide-style token compatibility, configure `DECIDE_AUTH_ACCESS_TOKEN_SECRET` and `DECIDE_AUTH_TOKEN_PREFIX`.

For generic external JWT compatibility only, configure `AUTH_JWT_PUBLIC_KEY` or `AUTH_JWT_SHARED_SECRET`, plus issuer/audience when needed.

V3 should replace this as the primary path with owned auth:

- register
- login
- refresh
- logout
- session revocation
- password reset
- account menu/session bridge support
