# Skill Rooms V3 Auth + Platform Correction

Last updated: 2026-05-27

## Decision

Skill Rooms should own authentication using the Decide-style account/session architecture.

Generic JWT provider settings are not the main production plan. They may remain as optional integration support later, but the default Skill Rooms platform should not depend on `AUTH_JWT_PUBLIC_KEY`, `AUTH_JWT_SHARED_SECRET`, or `AUTH_ISSUER` as if an external identity provider already exists.

## Why This Correction Exists

The Phase 1 auth adapter was too generic for the product direction. It supported dev tokens, Decide-style tokens, and generic JWT verification, but the user expectation was different:

- inspect Decide's auth depth
- bring that level of robustness into Skill Rooms
- do not leave Skill Rooms locked into fake auth
- do not force unclear external JWT configuration

V3 corrects this by making owned auth the primary path.

## Target Auth Model

Skill Rooms API should provide:

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /auth/me`
- `GET /auth/sessions`
- `POST /auth/sessions/revoke-others`
- `DELETE /auth/sessions/:id`
- password reset request and completion routes
- owner/admin/support/moderator/player role handling
- session-aware admin step-up
- audit events for auth-sensitive actions

## Target Data Model

Required tables:

- `auth_accounts`
- `auth_password_credentials`
- `auth_sessions`
- `auth_refresh_tokens` or refresh-token hash fields on sessions
- `auth_password_reset_tokens`
- `auth_login_attempts`
- `auth_audit_events`

These should connect cleanly to existing `app_users` records.

## Security Requirements

- Store password hashes with a modern password hashing strategy.
- Store refresh tokens hashed at rest.
- Rotate refresh tokens.
- Support session revocation.
- Track user agent, IP hash, last used time, and expiry.
- Rate-limit login, register, password reset, and refresh routes.
- Prevent suspended/banned users from receiving usable sessions.
- Require step-up for money-moving admin actions.
- Ensure owner role cannot be created casually through public registration.

## Web Contract

The web app should use a Decide-style session bridge:

- credentials login calls API login
- Next/web session stores only necessary session material
- backend access token is attached to authenticated API calls
- refresh is automatic when close to expiry
- logout clears web state and invalidates backend refresh/session
- account menu exposes profile, sessions, and sign out

## Local Development

Development helpers can exist, but they must be clearly isolated:

- no role picker as the main sign-in screen
- no dev token UX on production routes
- dev-only seed users are acceptable
- dev-only bypasses must fail launch checks outside development

## V3 Auth Execution

| Step | Name | Status | Notes |
|---|---|---:|---|
| 1 | Auth Model Design | Done | Owned auth direction documented in this correction note. |
| 2 | Auth Schema Migration | Done | Added credential, session, reset, login attempt, and audit-event tables. |
| 3 | Auth Service | Done | Added register/login/refresh/logout/session revocation and password reset foundation. |
| 4 | Web Session Bridge | Done | Replaced role-picker dev sign-in with real forms and session cookies. |
| 5 | Admin Step-Up Upgrade | Done | Step-up is now tied to the authenticated admin session with password-confirmed issuance instead of raw manual token fields. |
| 6 | Launch Check Update | Pending | Block production when dev auth or unsafe secrets are enabled. |

## Next Instruction

```text
Go ahead with Skill Rooms V3, Phase 3: App Shell Rebuild.
```
