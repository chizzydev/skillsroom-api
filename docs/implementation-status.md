# Skill Rooms API Implementation Status

Last updated: 2026-06-09

## Prevention Reference

- See `docs/auth-trust-prevention-playbook.md` before starting any new product or auth-heavy rebuild. It captures the Skillsroom lesson as a prevention standard, not a recovery note.

## Admin Step-Up UX Hardening

- Added production-capable `POST /auth/step-up` so authenticated operators can confirm their current password before sensitive actions.
- Step-up tokens are now bound to both the authenticated admin user and the current session, not just the user identity.
- Added expiry metadata in the step-up confirmation response so the web app can present a real unlock window instead of a raw token field.
- Sensitive admin mutations still enforce `x-admin-step-up`, but the intended operator experience is now password-confirmed session unlock, not token copy-paste.
- Failed and successful step-up confirmations now emit auth audit events for operator traceability.

## Realtime Product Feel

- Added durable realtime event infrastructure with `realtime_events` storage, audience scoping for player/operator visibility, and resumable event cursors.
- Added authenticated SSE stream at `/community/realtime/stream` for player and operator sessions.
- New stream connections now start from the latest visible event when no cursor is supplied, preventing fresh page loads from replaying old backlog as if it were new live activity.
- Core room, tournament, notification, funding, result, settlement, refund, moderation, and queue workflows now emit realtime events at commit boundaries.
- This layer is intentionally durable-first, so reconnects can resume from the last event id instead of relying on best-effort in-memory fanout only.

## V3 Recovery Track

The backend has useful domain foundations, but Phase 1 auth was too generic for the product direction. Skill Rooms should own auth using the Decide-style account/session model, not treat generic JWT provider settings as the primary production path.

| Phase | Name | Status | Notes |
|---|---|---:|---|
| V3-1 | Product UX Rewrite + Design Recovery Plan | Done | Web recovery blueprint created; API auth/platform correction documented. |
| V3-2 | Owned Auth Like Decide | Done | Added owned auth schema, password credentials, access/refresh sessions, auth routes, refresh rotation, logout, session revocation, password reset foundation, owner bootstrap, and web bridge support. |
| V3-3 | App Shell Rebuild | Done | API supports account menu/session controls needed by the rebuilt web shell. |
| V3-4 | Player Lobby V3 | Done | Lobby APIs provide live room data for mobile room cards and no preview rows. |
| V3-5 | Room Detail V3 | Done | Room detail APIs provide workflow state for funding, evidence, result, and settlement. |
| V3-6 | Admin Command Center V3 | Done | Admin APIs support the live funding/result/settlement/risk queues used by the command center. |
| V3-7 | Trust + Reputation Layer | Done | Added trust-summary query and endpoint with reputation, disputes, no-shows, game handle, profile readiness, and moderation status. |
| V3-8 | Design System Upgrade | Done | Web-owned phase; API remained compatible with upgraded loading/error surfaces. |
| V3-9 | Real Data Wiring Cleanup | Done | Added authenticated game catalog endpoint for active games and rulesets so create-room UI is API-driven. |
| V3-Auth+ | Username + Google Auth Enhancement | Done | Registration now creates usernames/profiles, login accepts email or username, and Google identity linking signs into the owned session model. |
| V3-10 | Mobile QA + Responsive Hardening | Next | Support web QA with predictable live data and stable route responses. |
| V3-11 | Closed Beta Readiness Review | Pending | Replace engineering-only launch checks with product/security/ops readiness gates. |
| T1 | Tournament Engine Phase 1 | Done | Added tournament product blueprint, advanced database schema, lifecycle state machine, money/scoring hardening, domain types, and db verification coverage. |
| T2 | Tournament API Foundation | Done | Added tournament query/service/controller/validator/route foundation, broad format expansion, list/detail/create/transition endpoints, and validator tests. |
| T6 | Registration + Roster Engine | Done | Added tournament registration endpoint, profile/game-account readiness checks, entry creation, captain roster member creation, and entry/member detail payloads. |
| T7 | Check-In Engine | Done | Added tournament check-in endpoint with lifecycle, duplicate, funding, and entry-status safeguards. |
| T8 | Prize Contribution Workflow | Done | Added contribution submission/review APIs for entry fees, sponsors, platform bonuses, and manual adjustments. |
| T9 | Seeding Engine | Done | Added operator seeding endpoint with registration-order, random, reputation, and strict manual seed assignment. |
| T10 | Stage Generator Core | Done | Added format-aware structure generation for brackets, groups, Swiss, leagues, heats, racing, and leaderboard formats. |
| T11 | Single Elimination Engine | Done | Added bye handling, bracket metadata, optional bronze shell, result sync, standings updates, and winner advancement. |
| T12 | Double Elimination Engine | Done | Added winners/losers advancement metadata, loser drops, bye propagation, standings updates, and conditional grand-final reset flow. |
| T13 | Round Robin Engine | Done | Added repeat round generation, home/away alternation, approved-result table updates, standings ranking, and tie-breaker metadata. |
| T14 | Swiss Engine | Done | Added record/score pairings, future-round generation from standings, bye assignment, repeat-pair prevention, and Swiss tie-breakers. |
| T15 | Group Stage + Playoffs | Done | Added group completion detection, qualifier advancement, playoff slot population, playoff byes, and finals bracket advancement. |
| T16 | League/Season Engine | Done | Added scheduled long-running rounds, league/season result sync, table standings, round/stage completion, and season completion routing. |
| T17 | Cumulative Scoring Engine | Done | Added admin-reviewed scoring for battle royale, racing, kill-count, placement, leaderboard, time-trial, and grand-prix tournament heats. |
| T18 | Tournament Match-Room Linkage | Done | Hardened generated head-to-head tournament match linking into active Skill Rooms match rooms with step-up, idempotent single-match checks, skip detail, and audit metadata. |
| T19 | Tournament Match Workspace | Done | Added persisted tournament match-room player check-ins, timeline payload support, state events, and security audit for linked tournament match rooms. |
| T20 | Admin Tournament Command Center | Done | Added tournament detail check-in payload support so ops can monitor entrants, match check-ins, rounds, linked rooms, disputes, and match oversight from live data. |
| T21 | Tournament Leaderboard + Standings | Done | Existing standings and prize allocation payloads now power web leaderboard placement, tie-breaker, and prize eligibility views without a duplicate standings store. |
| T22 | Tournament Result Review | Done | Added tournament match result review records, disputed match status, admin score confirmation, voids, forfeits, no-shows, DQs, linked-room transitions, and audit/security events. |
| T23 | Tournament Settlement | Done | Added tournament settlement records, prize payout queues, participant-entry refund queues, prize allocation reservation, and append-only ledger entries for payout and commission reservations. |
| T24 | Tournament Notifications + Invites | Done | Tournament registration, check-in, match-ready, result/dispute/penalty, payout, and refund events now create in-app notifications through the existing inbox. |
| T25 | Sponsor/Creator Tournament Tools | Done | Added tournament-scoped creator, co-host, and sponsor host grants, permissions, event-management controls, sponsor contribution tracking payloads, host notifications, and DB verification coverage. |
| T26 | Tournament Polish + Mobile QA | Done | API remained compatible while live tournament payloads powered bracket-map, standings, sponsor, settlement, and audit QA in the web app. |
| T27 | Security + Abuse Hardening | Done | Added tournament-specific mutation rate limits, moderation-status gates, duplicate active-entry/funding protection, and host-grant target restrictions. |
| T28 | Full QA + Regression | Done | Ran full API regression, migration/seed/verify, launch checks, and documented the web mobile QA pass against live tournament data. |
| T29 | Closed Beta Tournament Readiness | Done | Added tournament closed-beta runbook covering ops flow, admin workflow, incidents, money reconciliation, and go/no-go checks. |
| T30 | Tournament Evidence Upload Hardening | Done | Hardened evidence/proof URL validation so new match, funding, and tournament submissions only accept signed-format app files or HTTP(S) links. |
| T31 | Tournament Evidence Access Control | Done | Web evidence serving now authorizes hardened files against live API match-room and tournament context before releasing proof media. |
| T32 | Tournament Evidence Audit Trail | Done | Added persistent evidence access audit events for allowed opens, denials, invalid requests, missing files, and metadata mismatches. |
| T33 | Tournament Evidence Retention Policy | Done | Evidence access audit now records retention state, retain-until timestamps, legal-hold state, and retention-expired access attempts. |
| T34 | Tournament Evidence Legal Hold Workflow | Done | Evidence audit now accepts legal-hold applied/released events and records legal-hold state for retention investigations. |
| T35 | Tournament Evidence Export Package | Done | Evidence audit now supports file-scoped audit listing and export-generated audit events for evidence package manifests. |
| T36 | Tournament Evidence Chain-of-Custody Review | Done | Evidence audit now supports chain-reviewed events so custody reports are themselves part of evidence history. |
| T37 | Tournament Evidence Admin Review Dashboard | Done | No API changes required; web Risk Ops now consumes evidence audit events into grouped admin review verdicts and actions. |
| T38 | Tournament Evidence Storage Provider Adapter | Done | No API schema change required; web evidence storage now uses a provider adapter while API remains the provider-agnostic audit authority. |
| T39 | Tournament Evidence Cleanup/Quarantine Workflow | Done | Evidence audit now accepts quarantine and restore events while web owns quarantine-first storage movement. |
| T40 | Tournament Evidence Permanent Deletion Approval Workflow | Done | Evidence audit now accepts deletion request, approval, rejection, and deleted events while web preserves sidecar tombstones. |
| T41 | Tournament Evidence Provider Migration Readiness | Done | No API code changes required; API audit contract remains provider-agnostic while web owns migration readiness reporting. |
| T42 | Tournament End-to-End Operator QA | Done | Added non-mutating API operator QA gate for schema, route, controller, service, validator, and format coverage. |
| T43 | Closed Beta Tournament Launch Checklist | Done | Added API launch checklist gate, launch sign-off packet, database/money/incident readiness checks, and runbook links. |
| T44 | Live Closed Beta Tournament Dry Run | Done | Added API dry-run packet, mutation rehearsal expectations, API route/money/incident coverage, and dry-run gate requiring manual rehearsal. |
| T45 | Final Tournament Regression + Docs Handoff | Done | Added final handoff, reran full regression gates, documented stop condition, and closed the tournament engine phased build. |
| C1 | Public Community Blueprint | Done | Added community/virality API blueprint, public data contracts, social-proof controls, privacy/moderation boundaries, and roadmap. |
| C2 | Public Leaderboards | Done | Added public leaderboard filters, player ranking endpoint, campus profile field, safe score model, and completed match/tournament stats. |
| C3 | Winner Pages + Highlights | Done | Added public highlights feed, tournament champion page, match winner page, and public-safe approved result summaries. |
| C4 | Public Share Cards | Done | API remained compatible while the web app added metadata and OG card routes backed by existing public-safe community endpoints. |

See `docs/v3-auth-platform-correction.md` for the auth correction.

## Legacy Phase Status

| Phase | Name | Status | Notes |
|---|---|---:|---|
| 0 | Product Blueprint + Repo Setup | Done | API scaffold, middleware boundaries, docs, state-machine placeholder, tests, and launch check created. |
| 1 | Auth + Security Foundation | Done | Auth adapter supports dev, Decide-mobile HMAC tokens, and JWT verification; roles, origin guard, step-up foundation, security events, and auth routes are in place. |
| 2 | Database + Domain State Machine | Done | Production migrations, migration runner, seed runner, query modules, match room service, persistent transitions, and domain routes are in place. |
| 3 | Design System + App Shell | Done | Owned by `skill-rooms-web`; product shells and primitives are in place. |
| 4 | Player Profiles + Game Accounts | Done | Profile/game-account schema, queries, services, routes, validators, risk flags, and web profile surfaces are in place. |
| 5 | Match Rooms V1 | Done | Profile-gated room creation, lobby list/filter, open room, join by code, participants, and timeline. |
| 6 | Manual Funding + Ledger | Done | Manual funding submissions, admin review, step-up-gated approvals, and append-only ledger entries. |
| 7 | Evidence + Result Review | Done | Result claims, evidence items, opponent responses, admin review, and dispute/settlement routing. |
| 8 | Settlement + Refund Workflow | Done | Settlement reservation, commission reservation, payout queue, refund queue, and manual completion ledger entries. |
| 9 | Admin Risk + Moderation | Done | Risk flags, moderation actions, account restrictions, room holds, and risk dashboard APIs. |
| 10 | Notifications + Community Layer | Done | In-app notifications, preferences, room invites, activity feed, and leaderboard APIs. |
| 11 | Testing + Launch Checks | Next | Full regression suite and production launch checks. |
| 12 | Closed Beta Operations | Pending | Reconciliation, support, incident response. |
| 13 | Payment Upgrade Readiness | Pending | Provider adapter, virtual accounts, webhook idempotency. |

## Completed In Phase 0

- API package metadata and TypeScript config.
- Express app bootstrap with Helmet, CORS, JSON limits, request IDs, logging, and rate limiting.
- Centralized error and not-found handling.
- Auth and role middleware placeholders.
- Match state machine skeleton with tests.
- Launch check worker.
- Documentation baseline.

## Completed In Phase 1

- Auth adapter with three modes:
  - `dev` for local development tokens.
  - `decide-mobile` for your existing Decide-style HMAC access tokens.
  - `jwt` for future standard JWT integrations.
- `/auth/me`, `/auth/dev-token`, and `/auth/dev-step-up` routes.
- Role-aware auth middleware.
- Trusted-origin guard for mutating API requests.
- Admin step-up token foundation for future sensitive operations.
- Security event logging foundation.
- Phase 1 migration draft for security events and admin step-up events.
- Tests for dev tokens and admin step-up verification.
- Production launch checks that block unsafe auth settings.

## Verification Run

```bash
npm install
npm run typecheck
npm test
npm run launch:check
npm run build
npm run lint
npm audit
```

Result: all passed, with zero audit vulnerabilities.

## Phase 1 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities.

Live smoke:

- `POST /auth/dev-token` issued a development admin token.
- `GET /auth/me` returned the authenticated admin user.

## Completed In Phase 2

- Real SQL migration runner with checksum protection and transaction-safe application.
- Baseline database prerequisite migration.
- Core domain schema migration:
  - app users
  - team members
  - team invites
  - games
  - match rulesets
  - match rooms
  - match participants
  - match state events
  - domain events
- Owner/team model includes one platform owner with 100% ownership.
- Added `support` role for team members who can help operations without full admin authority.
- Seed runner for COD Mobile closed-beta game/ruleset.
- Typed query modules for users, teams, games, and match rooms.
- Persistent match room service:
  - create room
  - create creator participant
  - write initial state event
  - transition room status inside a DB transaction
  - fetch timeline
- Match room routes:
  - `POST /match-rooms`
  - `GET /match-rooms/:id/timeline`
  - `POST /match-rooms/:id/transitions`
- Match room validators and tests.

## Phase 2 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities.

Migration command:

```bash
npm run db:migrate
```

Result: initially failed while local PostgreSQL was not running. On 2026-05-26 the project was pointed at Supabase and migrations applied successfully.

## Completed In Phase 4

- Added profile/game-account migration:
  - `player_profiles`
  - `user_game_accounts`
  - `user_risk_flags`
- Added profile visibility, game account status, and risk flag status enums.
- Added profile/game account/risk flag domain types.
- Added username and game-handle normalization helpers.
- Added profile completion helper.
- Added profile validators and tests.
- Added profile query module.
- Added profile service:
  - current player profile bundle
  - profile upsert
  - game account upsert
  - admin profile read
- Added profile routes:
  - `GET /profiles/me`
  - `PUT /profiles/me`
  - `POST /profiles/me/game-accounts`
  - `GET /profiles/admin/:userId`

## Phase 4 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities.

## Completed In Phase 5

- Added Supabase database verification command:
  - `npm run db:verify`
- Verified core Supabase tables:
  - `schema_migrations`
  - `games`
  - `match_rulesets`
  - `app_users`
  - `player_profiles`
  - `match_rooms`
- Verified seeded game:
  - `cod-mobile`
- Added lobby listing with optional status filter.
- Enforced completed player profile before room creation or joining.
- Added creator/operator room opening:
  - `draft -> open`
- Added join-by-code flow:
  - validates room is open
  - blocks creator from joining own room
  - blocks full rooms
  - creates player B participant
  - moves `open -> awaiting_funding`
- Timeline now returns room, participants, and state events.
- Added/updated match room routes:
  - `GET /match-rooms`
  - `POST /match-rooms`
  - `POST /match-rooms/join`
  - `POST /match-rooms/:id/open`
  - `GET /match-rooms/:id/timeline`
  - `POST /match-rooms/:id/transitions`

## Phase 5 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run launch:check
npm audit
npm run db:verify
```

Result: all passed, with zero audit vulnerabilities. Supabase verification confirmed `cod-mobile` is active.

## Completed In Phase 6

- Added migration `004_manual_funding_and_ledger.sql`.
- Added manual funding tables:
  - `manual_funding_submissions`
  - `manual_funding_reviews`
- Added append-only ledger table:
  - `ledger_entries`
- Added ledger immutability trigger blocking update/delete.
- Added balanced ledger transaction service.
- Added manual funding service:
  - participant submits exact transfer reference/proof details
  - room moves `awaiting_funding -> funding_review`
  - operator approves or rejects submission
  - approved funding writes balanced debit/credit ledger entries
  - both approved participants move room to `funded`
  - rejected funding can move room back to `awaiting_funding`
- Added funding routes:
  - `GET /match-rooms/:id/funding`
  - `POST /match-rooms/:id/funding-submissions`
  - `GET /admin/funding/submissions`
  - `POST /admin/funding/submissions/:id/review`
- Admin review route requires support-or-higher role and admin step-up confirmation.
- Expanded database verification to include Phase 6 tables.

## Phase 6 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities. Supabase migration `004_manual_funding_and_ledger.sql` applied successfully.

## Completed In Phase 7

- Added migration `005_evidence_and_result_review.sql`.
- Added result/evidence tables:
  - `match_result_claims`
  - `match_evidence_items`
  - `match_result_responses`
  - `match_result_reviews`
- Added result claim service:
  - participant submits score claim
  - participant attaches required evidence
  - room can move `active -> awaiting_results -> under_review`
- Added opponent response service:
  - opponent can agree
  - opponent can dispute
  - disputed response moves room to `disputed`
- Added admin result review:
  - approve claim
  - reject claim
  - mark disputed
  - void match
- Admin approval can move room to `settlement_pending`; settlement itself remains Phase 8.
- Added result routes:
  - `GET /match-rooms/:id/results`
  - `POST /match-rooms/:id/result-claims`
  - `POST /match-rooms/result-claims/:id/responses`
  - `GET /admin/results/claims`
  - `POST /admin/results/claims/:id/review`
- Admin result review requires moderator-or-higher role and admin step-up confirmation.
- Expanded database verification to include Phase 7 tables.

## Phase 7 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities. Supabase migration `005_evidence_and_result_review.sql` applied successfully.

## Completed In Phase 8

- Added migration `006_settlement_and_refund_workflow.sql`.
- Added settlement tables:
  - `match_settlements`
  - `match_payouts`
  - `match_refunds`
- Added settlement reservation service:
  - requires `settlement_pending` room
  - requires admin-approved result claim
  - requires all participants funded
  - calculates gross pool, commission, and winner payout
  - creates payout queue item
  - writes balanced ledger entries:
    - debit `match_escrow`
    - credit `player_receivable`
    - credit `commission_revenue`
- Added manual payout completion:
  - requires queued payout
  - writes balanced ledger entries:
    - debit `player_receivable`
    - credit `platform_cash`
  - moves room to `completed` when allowed
- Added refund reservation:
  - creates refund queue items for approved-funded participants
  - writes balanced ledger entries:
    - debit `match_escrow`
    - credit `refund_liability`
- Added manual refund completion:
  - requires queued refund
  - writes balanced ledger entries:
    - debit `refund_liability`
    - credit `platform_cash`
  - marks participant funding as `refunded`
- Added admin settlement routes:
  - `GET /admin/settlements/settlements`
  - `POST /admin/settlements/settlements`
  - `GET /admin/settlements/payouts`
  - `POST /admin/settlements/payouts/:id/complete`
  - `GET /admin/settlements/refunds`
  - `POST /admin/settlements/refunds`
  - `POST /admin/settlements/refunds/:id/complete`
- All money-moving settlement/refund mutations require admin role and admin step-up confirmation.
- Expanded database verification to include Phase 8 tables.

## Phase 8 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities. Supabase migration `006_settlement_and_refund_workflow.sql` applied successfully.

## Completed In Phase 9

- Added migration `007_admin_risk_and_moderation.sql`.
- Added moderation tables:
  - `moderation_actions`
  - `room_moderation_holds`
- Extended `app_users` with `moderation_status`.
- Reused and expanded `user_risk_flags` as the core player risk queue.
- Added risk/moderation service:
  - create risk flag
  - update risk flag status
  - create moderation action
  - update user moderation status for warn/restrict/suspend/ban
  - create room hold
  - release room hold
  - risk dashboard counts
- Added admin risk routes:
  - `GET /admin/risk/dashboard`
  - `GET /admin/risk/flags`
  - `POST /admin/risk/flags`
  - `PATCH /admin/risk/flags/:id`
  - `GET /admin/risk/actions`
  - `POST /admin/risk/actions`
  - `GET /admin/risk/room-holds`
  - `POST /admin/risk/room-holds`
  - `POST /admin/risk/room-holds/:id/release`
- Restrictive account moderation actions require admin role and admin step-up confirmation.
- Expanded database verification to include Phase 9 moderation tables.

## Phase 9 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities. Supabase migration `007_admin_risk_and_moderation.sql` applied successfully.

## Completed In Phase 10

- Added migration `008_notifications_and_community.sql`.
- Added community tables:
  - `user_notifications`
  - `notification_preferences`
  - `room_invites`
  - `activity_feed_items`
- Added in-app notification service:
  - list notifications
  - mark one notification read
  - mark all notifications read
  - read/update notification preferences
- Added room invite service:
  - create room invite
  - notify invitee
  - list pending invites
  - accept/decline invite
  - notify inviter on response
- Added activity feed and leaderboard queries.
- Added community routes:
  - `GET /community/feed`
  - `POST /community/feed`
  - `GET /community/leaderboard`
  - `GET /community/notifications`
  - `POST /community/notifications/read-all`
  - `POST /community/notifications/:id/read`
  - `GET /community/notification-preferences`
  - `PUT /community/notification-preferences`
  - `GET /community/invites`
  - `POST /community/invites`
  - `POST /community/invites/:id/respond`
- Expanded database verification to include Phase 10 community tables.

## Phase 10 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities. Supabase migration `008_notifications_and_community.sql` applied successfully.

## Completed In V3 Phase 2

- Added migration `009_owned_auth_like_decide.sql`.
- Added owned auth tables:
  - `auth_password_credentials`
  - `auth_sessions`
  - `auth_password_reset_tokens`
  - `auth_login_attempts`
  - `auth_audit_events`
- Added Node `scrypt` password hashing without adding a new dependency.
- Added Skill Rooms access-token signing with the `skillrooms` token prefix.
- Added hashed refresh tokens and refresh-token rotation.
- Added session revocation and active session listing.
- Added password reset token foundation.
- Added optional owner bootstrap through:
  - `SKILL_ROOMS_OWNER_EMAIL`
  - `SKILL_ROOMS_OWNER_PASSWORD`
- Added/updated auth routes:
  - `POST /auth/register`
  - `POST /auth/login`
  - `POST /auth/refresh`
  - `POST /auth/logout`
  - `GET /auth/me`
  - `GET /auth/sessions`
  - `DELETE /auth/sessions/:id`
  - `POST /auth/sessions/revoke-others`
  - `POST /auth/password-reset/request`
  - `POST /auth/password-reset/complete`
- Updated `requireAuth` through `authAdapter` so owned Skill Rooms tokens verify against active DB sessions.
- Updated database verification to include V3 auth tables.
- Updated launch check phase marker to `v3-2`.

## V3 Phase 2 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities. Supabase migration `009_owned_auth_like_decide.sql` applied successfully.

## Completed In V3 Phase 7

- Added `profileQueries.findTrustSummaryByUserId`.
- Added a sanitized player trust summary service that returns:
  - reputation score
  - completed matches
  - wins and losses
  - disputes opened/lost
  - no-shows
  - profile completion state
  - primary game handle and verification status
  - moderation status
  - operator-only open risk flag count
  - derived trust level: `ready`, `review`, `blocked`, or `incomplete`
- Added `GET /profiles/trust/:userId`.
- Preserved privacy rules by hiding private identity details from non-operator/non-self requests.
- Updated `AppUserRow` to include `moderation_status`.

## V3 Phase 7 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities.

## Completed In V3 Phase 9

- Added `gameQueries.listActiveRulesets`.
- Added `gameController.catalog`.
- Added authenticated `GET /games`.
- Registered `gamesRouter` in the API route index.
- Updated launch check phase marker to `v3-9`.

## V3 Phase 9 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities.

## Owner Setup Flow

- Added one-time owner setup endpoints:
  - `GET /auth/owner-setup`
  - `POST /auth/owner-setup`
- Owner setup is available only while no active `team_members.is_platform_owner = TRUE` record exists.
- Successful setup creates or updates:
  - `app_users` with role `owner`
  - `auth_password_credentials`
  - `team_members` with `is_platform_owner = TRUE` and `ownership_percentage = 100`
  - `auth_audit_events` entry `auth.owner_setup_completed`
- Successful setup returns the same access/refresh session payload as login.

## Owner Setup Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities.

## Completed In V3 Auth Enhancement

- Added migration `010_google_auth_and_username.sql`.
- Added `auth_google_identities` for Google account linking without replacing Skill Rooms owned sessions.
- Added `GOOGLE_CLIENT_ID` API env support.
- Added Google auth routes:
  - `POST /auth/google`
  - `GET /auth/google-link`
  - `POST /auth/google-link`
- Registration now requires:
  - `username`
  - `email`
  - `password`
  - `password_confirm`
- New player registration creates a starter `player_profiles` row immediately.
- Login now accepts `identifier`, allowing either email or username.
- Google sign-in verifies Google ID tokens with `jose`, links by Google subject or verified email, creates a starter username/profile for new users, and returns the same access/refresh session payload as password login.
- Signed-in users can link a Google account later from account/profile settings; the API blocks linking a Google account already owned by another Skill Rooms account.
- Expanded `db:verify` to include `auth_google_identities`.

## V3 Auth Enhancement Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
npm audit
```

Result: all passed, with zero audit vulnerabilities. Supabase migration `010_google_auth_and_username.sql` applied successfully.

## Completed In Tournament Engine Phase 1

- Added `docs/tournament-engine-phase-1.md` as the tournament domain blueprint.
- Added migration `011_tournament_engine_phase_1.sql`.
- Added hardening migration `012_tournament_engine_money_and_scoring_hardening.sql`.
- Added tournament enums and tables:
  - `tournaments`
  - `tournament_state_events`
  - `tournament_entries`
  - `tournament_entry_members`
  - `tournament_stages`
  - `tournament_rounds`
  - `tournament_matches`
  - `tournament_match_sides`
  - `tournament_standings`
  - `tournament_prize_contributions`
  - `tournament_prize_allocations`
- Added explicit tournament scoring modes, prize distribution modes, and prize-pool contribution sources.
- Added tournament domain types to `src/types/domain.ts`.
- Added `src/services/tournamentStateMachine.ts` and tests.
- Expanded `db:verify` required table coverage for tournament tables.
- Documented the product architecture decision in `docs/architecture-decisions.md`.

## Tournament Engine Phase 1 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
```

Result: all passed. Supabase migrations `011_tournament_engine_phase_1.sql` and `012_tournament_engine_money_and_scoring_hardening.sql` applied successfully and database verification confirmed all tournament tables.

## Completed In Tournament Engine Phase T2

- Added migration `013_tournament_format_expansion.sql`.
- Expanded tournament formats:
  - `group_stage_playoffs`
  - `free_for_all`
  - `leaderboard`
  - `race`
  - `time_trial`
  - `grand_prix`
- Added `hybrid` tournament fee mode.
- Added tournament query module:
  - list tournaments with entry and approved-prize contribution counts
  - create tournament
  - fetch tournament detail with stages, rounds, matches, prize allocations, prize contributions, and state events
  - lock/update tournament status
  - create/list tournament state events
- Added tournament service:
  - game/ruleset validation
  - money policy validation
  - schedule validation
  - creation with initial `draft` state event
  - state transitions through `tournamentStateMachine`
  - security event recording
- Added tournament controller and routes:
  - `GET /tournaments`
  - `POST /tournaments`
  - `GET /tournaments/:id`
  - `POST /tournaments/:id/transitions`
- Added validator schemas and tests for advanced formats, hybrid events, cumulative scoring, and transitions.
- Registered `tournamentsRouter` in the API route index.

## Tournament Engine Phase T2 Verification Run

```bash
npm run typecheck
npm test
npm run db:migrate
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Supabase migration `013_tournament_format_expansion.sql` applied successfully.

## Completed In Tournament Engine Phase T6

- Added tournament registration API:
  - `POST /tournaments/:id/register`
- Added registration service logic:
  - requires `registration_open`
  - blocks duplicate active entries for the same user
  - enforces complete player profile
  - enforces age confirmation
  - enforces a primary, non-disabled game account for the tournament game
  - creates `registered` entries while capacity remains
  - creates `waitlisted` entries after `max_entries`
  - sets funding status to `not_required` for free/sponsored events and `pending` for paid/hybrid events
  - creates the captain `tournament_entry_members` row in the same transaction
  - records `tournament.entry_registered` security event
- Expanded tournament detail payloads with:
  - `entries`
  - `entry_members`
- Added registration validator payload.

## Tournament Engine Phase T6 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T7

- Added tournament check-in API:
  - `POST /tournaments/:id/check-in`
- Added check-in service rules:
  - tournament must be `registration_open` or `registration_locked`
  - user must already have an active tournament entry
  - already checked-in entries return idempotently
  - only `registered` entries can newly check in
  - paid/hybrid entries cannot check in while funding is pending, submitted, or rejected
  - check-in writes `checked_in_at` and moves entry status to `checked_in`
  - records `tournament.entry_checked_in` security event

## Tournament Engine Phase T7 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T8

- Added tournament contribution submission:
  - `POST /tournaments/:id/contributions`
- Added tournament contribution admin queue:
  - `GET /tournaments/admin/contributions`
  - `POST /tournaments/admin/contributions/:id/review`
- Contribution workflow supports:
  - `participant_entries`
  - `sponsor_contribution`
  - `platform_bonus`
  - `manual_adjustment`
- Participant entry contributions:
  - require the signed-in user to have a tournament entry
  - require exact entry fee amount
  - move entry funding to `submitted`
  - approval moves entry funding to `approved`
  - rejection moves entry funding to `rejected`
- Platform/manual adjustment submissions require operator role.
- Contribution proof is required except for platform bonus records.
- Review requires support-or-higher and admin step-up.

## Tournament Engine Phase T8 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T9

- Added tournament seeding API:
  - `POST /tournaments/:id/seeding`
- Added seeding service rules:
  - tournament must be `registration_locked` or already in `seeding`
  - only checked-in or already-seeded entries are seed eligible
  - checked-in/seeded entry count must meet `min_entries`
  - registration-order mode sorts by entry creation time
  - random mode uses a server-side shuffle
  - reputation mode sorts by captain reputation score, then registration time
  - manual mode requires every eligible entry ID exactly once
  - seed assignment clears old seeds before writing new seeds to avoid unique-index conflicts
  - first seed moves the tournament into `seeding`; reseeds are audited as same-state events
  - records `tournament.seeded` security events
- Added request validation for seed modes and manual seed payloads.

## Tournament Engine Phase T9 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed the tournament tables and migrations through `013_tournament_format_expansion.sql`.

## Completed In Tournament Engine Phase T10

- Added tournament structure generation API:
  - `POST /tournaments/:id/structure`
- Added format-aware stage generator logic for:
  - single elimination
  - double elimination
  - round robin
  - Swiss
  - group stage plus playoffs
  - league
  - season
  - free-for-all heats
  - leaderboard submissions
  - race
  - time trial
  - grand prix
- Added generator safeguards:
  - tournament must be in `seeding`
  - entrants must be seeded and meet `min_entries`
  - existing structure blocks duplicate generation unless `force` is explicitly provided
  - forced regeneration clears stages/rounds/matches/sides/standings through the tournament structure cascade before rebuilding
- Added query primitives for:
  - seeded entrant locking
  - stage creation
  - round creation
  - match creation
  - match side creation
  - standing creation
  - existing structure detection
  - generated structure deletion
- Structure generation now creates initial standings per generated stage.
- Tournament detail payload now includes `match_sides` so generated pairings/heats can be inspected by the web app.
- Generation transitions tournaments from `seeding` to `in_progress`, records a state event, and records a `tournament.structure_generated` security event.
- Added request validation for structure generation payloads.

## Tournament Engine Phase T10 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed the tournament stage, round, match, match-side, and standing tables.

## Completed Early For Tournament Engine Phase T18

- Added tournament match room linking API:
  - `POST /tournaments/:id/match-rooms`
- Added linking rules:
  - tournament must be `in_progress`
  - tournament must have a fixed ruleset before rooms can be created
  - only scheduled tournament matches with no existing `match_room_id` are candidates
  - optional `round_id` narrows linking to one round
  - optional `match_id` narrows linking to one match
  - only matches with exactly two resolved entrant sides are linked
  - unresolved future bracket slots and multi-entrant heats are skipped without corrupting structure
- Linked match rooms:
  - use the tournament game/ruleset/currency
  - use zero entry amount and zero commission because tournament entry/prize funding is tracked at tournament level
  - attach both entrant captains as joined participants
  - mark participant funding as `approved` under tournament funding policy
  - move the room to `active` for evidence/result workflows
  - write match room state events with tournament metadata
- Tournament matches are updated with:
  - `match_room_id`
  - `active` status
  - link audit metadata
- Added request validation coverage for match room linking payloads.

## Tournament Engine Phase T18 Foundation Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed match room and tournament link tables remain present.

## Completed In Tournament Engine Phase T11

- Upgraded the single-elimination generator from bracket shell creation into a real single-elimination engine.
- Added first-round bye handling:
  - bye-side records are marked as `bye`
  - entrant sides are marked as `won`
  - bye matches are completed immediately
  - bye winners advance into their next-round slots during generation
- Added single-elimination bracket metadata:
  - bracket size
  - bye count
  - final-round marker
  - next bracket path
  - next side index
  - finals policy metadata
- Added optional bronze/third-place match shell generation through tournament settings:
  - `third_place_match: true`
  - `bronze_match: true`
- Added approved-result sync from match rooms into tournament brackets:
  - admin-approved match room results locate the linked tournament match
  - winner and loser tournament match sides are marked
  - match status moves to `completed`
  - result summary and winner metadata are stored on the tournament match
  - standings increment winner wins/points and loser losses
  - winner advances to the correct next-round slot
  - semifinal losers can feed the bronze match when the bronze option is enabled
- Added same-transaction tournament audit events for single-elimination advancement.

## Tournament Engine Phase T11 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed tournament tables and migrations through `013_tournament_format_expansion.sql`.

## Completed In Tournament Engine Phase T12

- Upgraded the double-elimination generator from bracket shell creation into an executable bracket engine.
- Added explicit advancement metadata to winners-bracket matches:
  - winners advance through the winners bracket and then into grand final side 1
  - losers drop into the correct losers-bracket match and side
  - the 2-entry edge case routes the first-match loser directly into grand final side 2
- Added explicit advancement metadata to losers-bracket matches:
  - odd losers rounds feed the next same-index consolidation round
  - even losers rounds contract into the next losers round
  - the losers final winner advances into grand final side 2
  - losers-bracket losses are treated as elimination paths
- Added first-round winners-bracket bye handling for double elimination:
  - bye-side records are marked as `bye`
  - entrant sides are marked as `won`
  - bye winners advance through the winners bracket
  - missing loser drops are marked as bye slots in the losers bracket
  - losers-bracket bye matches can auto-complete when the only remaining entrant is known
  - bye-only losers-bracket slots propagate an empty bye forward instead of blocking later rounds
- Added conditional grand-final reset support:
  - `grand_final_reset_available` remains enabled by default
  - `grand_final_reset_available: false` or `grand_final_reset: false` disables the reset shell
  - if the losers-bracket finalist wins the first grand final, the engine fills the reset match
  - if the winners-bracket finalist wins the first grand final, the tournament path completes without reset
- Added approved-result sync for double-elimination match rooms:
  - admin-approved results mark winner and loser sides
  - standings increment winner wins/points and loser losses
  - match status moves to `completed`
  - winners and losers advance inside the same database transaction
  - tournament state events record advancement, elimination, and reset requirements

## Tournament Engine Phase T12 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed tournament tables and migrations through `013_tournament_format_expansion.sql`.

## Completed In Tournament Engine Phase T13

- Upgraded round-robin generation into a real everyone-plays-everyone table engine.
- Added repeat-round support through tournament settings:
  - `repeat_rounds` defaults to `1`
  - repeated cycles reuse the circle pairing model
  - even cycles flip home/away side order
  - stage settings store base round count, total round count, scoring policy, and tie-breaker order
- Added round and match metadata for table-based events:
  - cycle number
  - cycle round
  - group key
  - pairing model
  - home entry
  - away entry
  - tie-breaker policy
- Added approved-result sync for round-robin match rooms:
  - admin-approved results mark winner and loser sides
  - parsed score summaries write side scores where possible
  - standings increment wins, losses, and points inside the same transaction
  - score diff, points for, points against, matches played, win percentage, and head-to-head wins are stored as tiebreakers
  - rank recalculation runs after each approved result
  - tournament state events record table updates for audit review
- Added tournament detail standings to the API payload so player/admin pages can render live tables from the same source of truth.

## Tournament Engine Phase T13 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed tournament standings and tournament detail payload support remain healthy.

## Completed In Tournament Engine Phase T14

- Upgraded Swiss generation from first-round-only shell support into a dynamic Swiss engine.
- Added Swiss stage settings:
  - `swiss_rounds`
  - `pairing_policy: record_score_no_repeat`
  - `bye_policy: lowest_rank_without_prior_bye`
  - `win_points`
  - `draw_points`
  - `loss_points`
  - `bye_points`
  - configurable tie-breaker order
- Added first-round Swiss pairings from seeded standings.
- Added automatic next-round pairing generation after the current Swiss round is fully completed.
- Added Swiss pairing logic that:
  - sorts entrants by live points, record, and tie-breakers
  - pairs players with similar score/record
  - prevents repeat pairings when another valid opponent exists
  - records when a forced repeat pairing is unavoidable
  - assigns odd-field byes to the lowest-ranked entrant without a prior bye when possible
- Added Swiss bye handling:
  - bye match side is marked as `bye`
  - entrant side is marked as `won`
  - bye match completes immediately
  - standings receive bye points and bye metadata
- Added Swiss approved-result sync from match rooms:
  - admin-approved results mark winner and loser sides
  - parsed score summaries write side scores where possible
  - standings update wins, losses, points, score diff, points for/against, matches played, win percentage, and opponent metadata
  - Buchholz and opponent match-win percentage are recalculated from prior pairings
  - rankings recalculate after each approved result
  - tournament state events record table updates and next-round generation

## Tournament Engine Phase T14 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed tournament tables, Swiss rounds, matches, sides, standings, and state-event dependencies remain healthy.

## Completed In Tournament Engine Phase T15

- Upgraded group-stage playoffs from group tables plus empty playoff shells into a connected multi-stage engine.
- Added playoff stage advancement metadata:
  - next playoff match path
  - next playoff side index
  - final match marker
  - advancement rule metadata
- Added group-stage approved-result sync:
  - admin-approved group results update match sides and match status
  - group standings update wins, losses, points, score diff, points for/against, matches played, and win percentage
  - group standings rerank after each result
  - group-stage table update events are recorded for audit
- Added group completion detection:
  - every generated group stage must have all matches completed
  - playoff population is skipped until all groups are complete
  - already-populated playoffs are not duplicated
- Added qualifier-to-playoff advancement:
  - `qualifiers_per_group` controls top-N advancement
  - qualifiers are pulled from ranked group standings
  - playoff slots use seeded bracket positions
  - qualifier metadata records source group, group rank, group points, and advancement rule
- Added playoff bye handling:
  - empty playoff seeds become bye sides
  - single-entrant playoff matches auto-complete
  - bye winners advance through the playoff bracket
- Added playoff approved-result sync:
  - admin-approved playoff results mark winner and loser sides
  - playoff winners advance to the next finals match
  - playoff standings rows are updated for audit/table visibility
  - final-path completion is recorded in tournament state events

## Tournament Engine Phase T15 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed tournament group, finals, match-side, standings, and state-event dependencies remain healthy.

## Completed In Tournament Engine Phase T16

- Upgraded league and season formats from generic round-robin reuse into scheduled long-running table competitions.
- Added schedule settings for league/season generation:
  - `schedule_start_at` comes from tournament `starts_at`
  - `round_interval_days` controls spacing between rounds
  - `match_spacing_minutes` controls spacing between matches inside the same round
  - stage settings store schedule policy and total round count
- Added scheduled round and match creation:
  - tournament rounds receive `starts_at`
  - tournament matches receive `scheduled_at`
  - match metadata stores scheduled start, round interval, and match spacing policy
- Expanded approved-result sync to `league` and `season` formats:
  - admin-approved match-room results update match sides and match status
  - table standings update wins, losses, points, score diff, points for/against, matches played, win percentage, and opponent metadata
  - standings rerank after each approved result
- Added league/season completion detection:
  - completed rounds are marked `completed`
  - when every generated league/season match is completed, the stage is marked `completed`
  - tournaments in `in_progress` move to `settlement_pending`
  - tournament state events record table updates and season completion

## Tournament Engine Phase T16 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed tournament rounds, scheduled matches, standings, and lifecycle dependencies remain healthy.

## Completed In Tournament Engine Phase T17

- Added tournament-native cumulative score application for formats that cannot safely fit the 1v1 match-room result model:
  - `free_for_all`
  - `leaderboard`
  - `race`
  - `time_trial`
  - `grand_prix`
- Added secured operator endpoint:
  - `POST /tournaments/:id/cumulative-scores`
  - requires moderator role access and admin step-up
  - locks the tournament, match, and stage before writing results
- Added cumulative scoring inputs per entrant:
  - placement
  - raw score
  - kills
  - time in milliseconds
  - bonus points
  - penalty points
  - result metadata
- Added cumulative scoring calculation:
  - configurable placement points from stage/tournament settings
  - configurable kill points from stage/tournament settings
  - total points from raw score, placement points, kill points, bonus, and penalty
- Added match-side result persistence:
  - score
  - winner flag for first place
  - placement/time/kill/score metadata
  - scorer audit metadata
- Added standings accumulation and reranking:
  - cumulative score
  - kills
  - events played
  - best placement
  - best time
  - rank updates after each scored match
- Added cumulative stage completion detection:
  - rounds complete when every generated heat/race is scored
  - stages complete when every round is complete
  - tournament moves toward `settlement_pending` when cumulative play is fully scored
- Added validator coverage for cumulative scoring payloads.

## Tournament Engine Phase T17 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed tournament matches, match sides, standings, state events, and cumulative-format dependencies remain healthy.

## Completed In Tournament Engine Phase T18

- Hardened tournament match-room linking as a production operator workflow:
  - `POST /tournaments/:id/match-rooms`
  - requires moderator role access
  - now requires admin step-up
  - service-level operator guard remains enforced
- Preserved the core architecture decision:
  - generated head-to-head tournament matches create/link normal Skill Rooms `match_rooms`
  - match room funding/evidence/result/dispute/settlement workflows remain reusable
  - multi-entrant heats stay tournament-native and are scored through the cumulative scoring engine
- Strengthened link candidate behavior:
  - bulk/round linking only targets unlinked scheduled matches
  - specific match linking can safely return an already-linked room instead of pretending the match is missing
  - only exactly two resolved entrant sides are linkable
  - duplicate captain slots are skipped instead of creating invalid rooms
- Expanded link response/audit metadata:
  - newly linked room count
  - existing room count for idempotent retries
  - skipped match count
  - skipped match details and reasons
  - round/match filters used by the operator
- Linked match rooms continue to be created as active zero-fee tournament rooms:
  - tournament IDs, stage IDs, round IDs, match IDs, bracket paths, entry IDs, side IDs, and seeds are written into room/participant metadata
  - tournament match records receive `match_room_id`
  - tournament state events and security events record the operation

## Tournament Engine Phase T18 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed match rooms, tournament match links, tournament match sides, and state-event dependencies remain healthy.

## Completed In Tournament Engine Phase T19

- Added persisted player check-ins for linked tournament match rooms:
  - new `tournament_match_check_ins` table
  - unique check-in per tournament match and user
  - unique check-in per match room participant
  - links tournament, tournament match, match room, participant, and user
- Added match-room timeline payload support:
  - `GET /match-rooms/:id/timeline` now includes `tournament_match_check_ins`
  - existing non-tournament room timeline behavior remains compatible
- Added player check-in endpoint:
  - `POST /match-rooms/:id/tournament-check-in`
  - only joined room participants can check in
  - only linked tournament match rooms are eligible
  - check-in opens only for funded/active/result-review room states
  - repeated check-ins are idempotent at the database layer
- Added audit and security events:
  - match state event `tournament_match_player_checked_in`
  - security event `tournament_match.checked_in`
  - metadata records tournament, tournament match, match room, participant, slot, and room status
- Updated database verification to require `tournament_match_check_ins`.

## Tournament Engine Phase T19 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
```

Result: all passed. Migration `014_tournament_match_workspace.sql` applied and database verification confirmed the tournament match check-in table.

## Completed In Tournament Engine Phase T20

- Extended tournament detail payloads for admin command-center oversight:
  - `match_check_ins`
  - persisted tournament match check-in rows
  - tournament, match, room, participant, user, timestamp, and metadata fields
- Kept existing tournament detail payload compatibility:
  - entries
  - entry members
  - stages
  - rounds
  - matches
  - match sides
  - standings
  - prize allocations
  - prize contributions
- Enabled admin UI to consume real command-center data without preview/static rows:
  - entrants
  - registration check-ins
  - match check-ins
  - seeded entries
  - active/open rounds
  - linked match rooms
  - matches awaiting results, under review, or disputed

## Tournament Engine Phase T20 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Database verification confirmed the tournament match check-in table and tournament dependencies remain healthy.

## Completed In Tournament Engine Phase T21

- Confirmed the existing tournament detail payload already exposes the right leaderboard source-of-truth records:
  - `standings`
  - `prize_allocations`
  - stages/groups for standings scope labels
  - entries for participant labels
- Web leaderboard and admin command-center views now derive:
  - placements
  - points
  - W-L-D records
  - tie-breaker values
  - prize eligibility
  - payout status
- No API schema fork was added for this phase:
  - standings remain stored in `tournament_standings`
  - prize eligibility remains explicit in `tournament_prize_allocations`
  - match engines continue updating standings as results are approved

## Tournament Engine Phase T21 Verification Run

No backend code changes were required for this phase. The existing API payload contract remains compatible with the upgraded web leaderboard.

## Completed In Tournament Engine Phase T22

- Added migration `015_tournament_result_review.sql`:
  - `tournament_match_result_reviews`
  - `tournament_result_review_decision`
  - `disputed` tournament match status
- Added tournament result review API:
  - `POST /tournaments/:id/matches/:matchId/result-review`
  - protected by moderator role and admin step-up
- Supported admin result decisions:
  - score confirmation
  - dispute marking
  - match voiding
  - entrant forfeits
  - entrant no-shows
  - entrant disqualification
- Result decisions write tournament audit records and security events.
- Confirmed head-to-head decisions reuse existing tournament advancement when a linked match room and participant mapping exist.
- Fallback generic result handling updates tournament match sides and standings for tournament-native decisions.
- Linked match rooms are moved toward settlement, dispute, or void states according to the tournament decision.
- Disqualification decisions update the tournament entry status and retain review metadata.

## Tournament Engine Phase T22 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
```

Result: all passed. Migration `015_tournament_result_review.sql` applied and database verification confirmed `tournament_match_result_reviews`.

## Completed In Tournament Engine Phase T23

- Added migration `016_tournament_settlement.sql`:
  - `tournament_settlements`
  - `tournament_payouts`
  - `tournament_refunds`
  - tournament settlement, payout, and refund status enums
- Added tournament settlement APIs:
  - `POST /tournaments/:id/settlement`
  - `POST /tournaments/:id/refunds`
  - both require admin role and admin step-up
- Settlement reservation now:
  - calculates gross prize pool from approved contributions or guaranteed/sponsored prize settings
  - reserves platform commission
  - creates payout queues for payable prize allocations
  - auto-creates payout allocations from ranked standings when no allocation exists
  - writes balanced ledger entries for payout and commission reservation
  - writes tournament state-event audit and security events
- Refund reservation now:
  - queues refunds for approved participant-entry contributions
  - writes balanced ledger entries into refund liability
  - writes tournament state-event audit and security events

## Tournament Engine Phase T23 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
```

Result: all passed. Migration `016_tournament_settlement.sql` applied and database verification confirmed tournament settlement, payout, and refund tables.

## Completed In Tournament Engine Phase T24

- Added tournament notification emission through the existing `user_notifications` table.
- Registration now notifies the registering captain:
  - `tournament_registration`
- Tournament check-in now notifies the checked-in captain:
  - `tournament_check_in`
- Linked tournament match rooms now notify assigned captains:
  - `tournament_match_ready`
  - notification metadata includes tournament match, stage, round, entry, and room code
- Tournament result review now notifies entrants for:
  - score confirmations
  - disputes
  - voided matches
  - forfeits
  - no-shows
  - disqualifications
- Tournament settlement now notifies prize recipients:
  - `tournament_payout_queued`
- Tournament refund reservation now notifies refundable entrants:
  - `tournament_refund_queued`
- Notifications reuse the current inbox route and notification API:
  - no separate inbox
  - no fake/static notification rows
  - no external email/SMS automation before provider direction is confirmed

## Tournament Engine Phase T24 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:verify
npm run launch:check
```

Result: all passed. Existing notification tables and tournament settlement/result tables verified healthy.

## Completed In Tournament Engine Phase T25

- Added `tournament_hosts` with tournament-scoped creator, co-host, and sponsor roles.
- Added host permissions for:
  - `manage_event`
  - `manage_sponsors`
  - `view_finances`
- Tournament creation now automatically records the creator as an active tournament host.
- Added host grant APIs:
  - `GET /api/tournaments/:id/hosts`
  - `POST /api/tournaments/:id/hosts`
- Added host-managed event controls:
  - `PATCH /api/tournaments/:id/host-event`
- Host grants require step-up and are audited through tournament state events plus security events.
- Host grants notify the newly added creator/co-host/sponsor through the existing notification system.
- Tournament detail payloads now include host records with username/display/email context.
- Database verification now includes `tournament_hosts`.

## Tournament Engine Phase T25 Verification Run

```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
```

Result: all passed. Migration `017_tournament_hosts.sql` applied and database verification confirmed `tournament_hosts`.

## Completed In Tournament Engine Phase T26

- No new API schema or route changes were required for the polish pass.
- Confirmed the existing tournament detail payload already exposes the data needed for production-grade web polish:
  - stages, rounds, matches, sides, and linked room IDs
  - standings, tie-breakers, placements, and prize allocation rows
  - sponsor/creator host data and contribution totals
  - state events with metadata for audit views
- Used live development data to verify web/admin tournament QA against real API-backed payloads instead of static preview rows.
- Kept external payment automation deferred; settlement, prize, refund, commission, and sponsor workflows still use the manual/internal ledger model already implemented.

## Tournament Engine Phase T26 Verification Run

```bash
npm run typecheck
npm run lint
npm test
```

Result: all passed. Web browser QA confirmed the API payload shape supports bracket-map, standings, admin audit, and sponsor tooling without additional backend changes.

## Completed In Tournament Engine Phase T27

- Added dedicated tournament mutation throttles:
  - player actions: registration and check-in
  - money actions: entry/sponsor/platform/manual contributions
  - admin actions: creation, host grants, event edits, transitions, seeding, generation, linking, scoring, result review, settlement, refunds, and contribution review
- Integrated moderation status into tournament abuse controls:
  - restricted, suspended, and banned accounts are blocked from tournament registration, check-in, entry funding, and sponsor contributions
  - watchlisted accounts are allowed but logged as tournament abuse-guard events
  - suspended/banned/inactive users cannot be granted tournament host access
- Hardened duplicate participant protection by locking active captain entries before registration returns or creates an entry.
- Added active-entry database uniqueness so withdrawn/disqualified/refunded rows do not permanently block a future legitimate entry, while active duplicate entries remain impossible.
- Added active participant-entry funding uniqueness so one tournament entry cannot carry multiple submitted/approved entry-fee proofs.
- Added duplicate active funding detection before creating a participant-entry contribution.
- Kept external payment automation deferred; this phase only hardens manual proof, ledger, host, and tournament action safety.

## Tournament Engine Phase T27 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run db:migrate
npm run db:verify
npm run launch:check
```

Result: all passed. Migration `018_tournament_security_abuse_hardening.sql` applied and database verification confirmed the tournament security indexes.

## Completed In Tournament Engine Phase T28

- Ran the API regression stack:
  - typecheck
  - lint
  - unit/validator/state-machine tests
  - production build
- Re-ran database migration and confirmed all 19 migrations are applied through `018_tournament_security_abuse_hardening.sql`.
- Re-ran the core seed script and verified seeded core data, including the active `cod-mobile` game lane.
- Re-ran database verification and confirmed tournament tables, settlement tables, notification tables, risk tables, and security-hardening migration presence.
- Re-ran the API launch check.
- Confirmed the API supported live web browser QA for:
  - public tournament board
  - tournament detail
  - admin tournament command center
- The seed command initially hit a Windows sandbox `spawn EPERM`; rerunning the same `npm run db:seed` command with approved execution completed successfully.

## Tournament Engine Phase T28 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run db:migrate
npm run db:seed
npm run db:verify
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T29

- Added `docs/tournament-closed-beta-runbook.md` as the API-owned tournament operations source of truth.
- Documented closed-beta tournament operating principles:
  - named operator ownership
  - reviewed funding proofs
  - auditable match/result decisions
  - settlement/refund reservation before manual execution
  - reconciliation notes after external transfer
- Added lifecycle runbook coverage for:
  - draft
  - published
  - registration open
  - registration locked
  - seeding
  - in progress
  - under review/disputed
  - settlement pending
  - completed
- Added incident checklist for duplicate accounts, payment-reference reuse, conflicting evidence, no-shows, collusion, sponsor contribution disputes, and operator mistakes.
- Added money reconciliation checklist for contribution totals, prize allocations, payout/refund rows, commission ledger entries, and external transfer references.
- Added closed-beta go/no-go criteria for tournament operations.
- Kept current limits explicit: external payment automation, email/SMS, evidence storage, and manual reconciliation remain closed-beta constraints.

## Tournament Engine Phase T29 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T30

- Added shared evidence URI validation for API result, funding, and tournament contribution validators.
- New app-hosted evidence/proof URLs must now match the hardened `evidence-v1_*` file naming contract.
- External evidence/proof links are limited to HTTP(S) URLs.
- Loose internal paths like `/api/evidence-files/demo-proof.png` are rejected for new API submissions.
- Added validator coverage for:
  - hardened result evidence file URLs
  - loose result evidence path rejection
  - hardened manual funding proof URLs
  - loose manual funding proof path rejection
  - hardened tournament contribution proof URLs
  - loose tournament contribution proof path rejection
- Web evidence storage now creates hardened filenames and sidecar metadata that includes context, uploader, MIME type, evidence type, byte size, SHA-256 digest, and timestamp.
- Web evidence upload now validates file size, MIME type, and basic magic bytes before writing files.
- Evidence file serving now validates filenames, checks metadata for hardened files, emits stricter security headers, and keeps legacy pre-hardening files viewable for authenticated users so existing evidence links are not orphaned.
- Tournament contribution uploads now mark stored files with tournament context metadata.

## Tournament Engine Phase T30 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T31

- No API schema or route changes were required for this phase.
- The web evidence-serving route now uses existing API detail endpoints to authorize hardened evidence files:
  - match-room evidence checks `/match-rooms/:id/timeline`
  - tournament evidence checks `/tournaments/:id`
- API-side tournament and match payloads now act as the source of truth for evidence visibility decisions.
- Hardened match-room proof media is limited to the uploader, active operators, the room creator, or reserved/joined room participants.
- Hardened tournament proof media is limited to the uploader, active operators, the tournament creator, or active tournament hosts.
- Legacy evidence remains authenticated-only because historical files do not carry sidecar context metadata.

## Tournament Engine Phase T31 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T32

- Added persistent security event query support for writing and listing `security_events`.
- Added evidence access audit validation for:
  - allowed
  - denied
  - invalid request
  - metadata mismatch
  - not found
- Added authenticated evidence audit endpoints:
  - `POST /evidence/access-events`
  - `GET /evidence/access-events?limit=50`
- The list endpoint requires support-or-higher access and feeds the web Risk Ops audit table.
- Evidence audit records store actor, uploader/target user, request metadata, context type, context ID, file name, access reason, storage mode, MIME type, byte size, SHA-256, and status code.
- Added validator tests for accepted hardened evidence audit events and invalid action rejection.
- Database verification now includes the existing `security_events` and `admin_step_up_events` tables so audit infrastructure is checked during launch readiness.

## Tournament Engine Phase T32 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T33

- Extended evidence access audit validation with retention fields:
  - `retention_state`
  - `retain_until`
  - `legal_hold`
- Added `retention_expired` as a first-class evidence access audit action.
- Evidence access audit records now persist retention state details in `security_events.metadata`.
- Added validator coverage for retention-expired audit events.
- Added `docs/evidence-retention-policy.md` to document API-side audit expectations.
- The API remains the audit authority while the web app remains the provider-backed evidence retention authority.

## Tournament Engine Phase T33 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T34

- Extended evidence audit validation with legal-hold mutation actions:
  - `legal_hold_applied`
  - `legal_hold_released`
- Legal-hold mutation audit events carry retention state, retain-until timestamp, and legal-hold status.
- Added validator coverage for legal-hold audit payloads.
- Updated API evidence retention policy docs with legal-hold audit expectations.
- API remains the persistent audit authority while web evidence metadata remains the provider-backed retention authority.

## Tournament Engine Phase T34 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T35

- Added file-scoped evidence audit filtering:
  - `GET /evidence/access-events?file_name=...`
- Added `exported` as a first-class evidence audit action.
- Evidence export audit events persist retention state, retain-until timestamp, legal-hold status, context, uploader, MIME type, byte size, and SHA-256.
- Added validator coverage for export audit payloads.
- Updated API retention policy docs with evidence export audit expectations.

## Tournament Engine Phase T35 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T36

- Added `chain_reviewed` as a first-class evidence audit action.
- Chain review audit events persist retention state, retain-until timestamp, legal-hold status, context, uploader, MIME type, byte size, and SHA-256.
- Added validator coverage for chain-of-custody review audit payloads.
- Updated API retention policy docs with chain-of-custody audit expectations.
- The API continues to provide file-scoped audit events for web custody review generation.

## Tournament Engine Phase T36 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T37

- No API code changes were required for this phase.
- Existing file-scoped and recent evidence audit events now power the web Evidence Admin Review Dashboard.
- Web operators can group evidence audit events into review verdicts without adding a duplicate evidence review store.
- API remains the persistent audit source for access, legal hold, export, and chain-review events.

## Tournament Engine Phase T37 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed.

## Completed In Tournament Engine Phase T38

- No API code changes were required for this phase.
- Web evidence storage now goes through an adapter boundary for media and sidecar metadata operations.
- API evidence audit remains provider-agnostic and continues to receive access, retention, legal-hold, export, and chain-review events.
- Future external storage providers should keep the API audit contract stable by continuing to send provider-independent evidence metadata:
  - file name
  - context type
  - context ID
  - uploader
  - MIME type
  - byte size
  - SHA-256
  - retention state
  - legal-hold state

## Tournament Engine Phase T38 Verification Run

No backend code changes were required for this phase. The existing API audit contract remains compatible with the web storage provider adapter.

## Completed In Tournament Engine Phase T39

- Extended evidence audit validation with cleanup actions:
  - `quarantined`
  - `restored`
- Evidence quarantine/restore events persist the same provider-agnostic evidence metadata as prior audit events:
  - file name
  - context type
  - context ID
  - uploader
  - retention state
  - retain-until timestamp
  - legal-hold state
- Quarantine events are warning-severity audit records.
- Restore events are info-severity audit records.
- API remains the persistent audit authority while the web app owns sidecar cleanup state and provider storage movement.

## Tournament Engine Phase T39 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed. Evidence audit validator coverage now includes quarantine and restore events.

## Completed In Tournament Engine Phase T40

- Extended evidence audit validation with permanent deletion workflow actions:
  - `deletion_requested`
  - `deletion_approved`
  - `deletion_rejected`
  - `deleted`
- Deletion workflow events persist provider-agnostic evidence metadata:
  - file name
  - context type
  - context ID
  - uploader
  - retention state
  - retain-until timestamp
  - legal-hold state
- Request, approval, and rejection events are info-severity audit records.
- Deleted events are warning-severity audit records.
- API remains the persistent audit authority while the web app owns media deletion, sidecar tombstones, and operator separation.

## Tournament Engine Phase T40 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed. Evidence audit validator coverage now includes deletion approval workflow events.

## Completed In Tournament Engine Phase T41

- No API code changes were required for this phase.
- Web now provides the final evidence provider migration readiness report.
- API remains storage-provider agnostic.
- Future provider migration must preserve the current audit contract:
  - file name
  - context type
  - context ID
  - uploader
  - MIME type
  - evidence type
  - byte size
  - SHA-256
  - retention state
  - retain-until timestamp
  - legal-hold state
  - cleanup state
- No API route change is needed unless that audit contract changes.

## Tournament Engine Phase T41 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
```

Result: all passed. Provider migration readiness is web-owned and did not require API schema or route changes.

## Completed In Tournament Engine Phase T42

- Added API operator QA worker:
  - `src/workers/tournament-operator-qa-check.ts`
  - script: `npm run tournament:operator-qa`
- The API QA gate checks:
  - tournament schema migrations from T1 through security hardening
  - public and admin tournament routes
  - tournament controller workflow coverage
  - tournament service lifecycle coverage across all supported formats
  - validators for player, money, admin, host, result, settlement, and refund mutations
- Added `docs/tournament-end-to-end-operator-qa.md` as the API-side T42 QA source of truth.
- Updated `docs/tournament-closed-beta-runbook.md` so pre-event checks include `npm run tournament:operator-qa`.
- Corrected the runbook evidence limit to reflect the completed hardening, access-control, audit, retention, legal-hold, export, custody, quarantine, deletion, and migration-readiness work.

## Tournament Engine Phase T42 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
npm run tournament:operator-qa
```

Result: all passed. The operator QA gate returned `ready`, five passed checks, and zero failed checks.

## Completed In Tournament Engine Phase T43

- Added API closed-beta tournament launch checklist:
  - `docs/tournament-closed-beta-launch-checklist.md`
- Added API launch checklist worker:
  - `src/workers/tournament-launch-checklist.ts`
  - script: `npm run tournament:launch-checklist`
- The API launch checklist verifies:
  - launch verification scripts are registered
  - launch docs exist
  - Product/Ops, Risk/Evidence, Money/Reconciliation, Technical, and Go/No-Go sign-offs are documented
  - database launch coverage includes migrate, verify, tournament schema migrations, and rollback ownership
  - manual money launch coverage includes disabled external automation, reconciliation, commission ledger, and payout/refund controls
  - incident launch coverage includes stopping state advancement, preserving evidence, and no-go conditions
- Updated the API runbook and T42 QA doc to point to the T43 launch checklist.

## Tournament Engine Phase T43 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
npm run tournament:operator-qa
npm run tournament:launch-checklist
```

Result: all passed. The launch checklist returned `ready`, six passed checks, and zero failed checks.

## Completed In Tournament Engine Phase T44

- Added API live closed-beta tournament dry-run packet:
  - `docs/tournament-live-closed-beta-dry-run.md`
- Added API dry-run checker:
  - `src/workers/tournament-live-dry-run-check.ts`
  - script: `npm run tournament:dry-run-check`
- The dry-run packet documents:
  - API routes exercised by the browser-led rehearsal
  - database readiness expectations
  - manual money and reconciliation rehearsal
  - evidence/risk rehearsal
  - incident protocol
  - dry-run transcript template
  - exit criteria and no-go conditions
- The checker intentionally returns `ready_for_manual_rehearsal` until operators complete the rehearsal against the intended closed-beta database.

## Tournament Engine Phase T44 Verification Run

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run launch:check
npm run tournament:operator-qa
npm run tournament:launch-checklist
npm run tournament:dry-run-check
```

Result: all passed. The dry-run checker returned `ready_for_manual_rehearsal`, with zero failures and one expected warning that the manual mutation rehearsal still needs to be performed against the intended closed-beta database.

## Completed In Tournament Engine Phase T45

- Added final API tournament handoff:
  - `docs/tournament-final-handoff.md`
- Consolidated the built API scope, source documents, verification commands, closed-beta warning, manual handoff steps, limits, and stop condition.
- Confirmed the tournament engine phased build is complete.
- Replaced the next-phase instruction with a stop condition: continue only for defect fixes, authenticated dry-run findings, Kora/payment-provider integration after approval, evidence provider migration, or new approved product scope.

## Tournament Engine Phase T45 Verification Run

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

Result: all passed. The dry-run checker returned the expected `ready_for_manual_rehearsal` warning because the authenticated rehearsal remains a human-operated closed-beta step.

## Setup Commands For A Fresh Checkout

```bash
npm install
npm run typecheck
npm test
npm run launch:check
npm run tournament:operator-qa
npm run tournament:launch-checklist
npm run tournament:dry-run-check
```

## Tournament Engine Track

```text
Tournament engine phased build complete at T45. Continue only for defect fixes, authenticated dry-run findings, Kora/payment-provider integration after approval, evidence provider migration, or new approved product scope.
```

## Community + Virality Track

The Community + Virality track starts after the tournament engine is closed. It should expose public, truthful, moderation-safe community data without reopening tournament architecture or automating payment claims before Kora/payment-provider approval.

## Completed In Community + Virality Phase C1

- Added API community/virality blueprint:
  - `docs/community-virality-blueprint.md`
- Defined public API/data contracts for:
  - leaderboards
  - winner pages
  - tournament highlights
  - clan/team profiles
  - referral attribution
  - community announcements
  - livestream links
  - social proof metrics
- Defined safe social proof before Kora:
  - allowed: matches completed, tournaments hosted, winners crowned, rooms created, disputes resolved
  - cautious: prize reserved, payout queued, refund queued
  - blocked until verified: `NGN X paid out`, `NGN X withdrawn`, `instant payout`, `guaranteed cashout`
- Defined privacy and moderation requirements for public endpoints.
- Listed likely future schema areas while preferring computed public data from existing match/tournament tables before adding duplicate stores.
- Added C1-C10 roadmap with C2 as the next implementation phase.

## Community + Virality Phase C1 Verification

Documentation-only phase. No code changes were required.

## Completed In Community + Virality Phase C2

- Added migration `019_community_public_leaderboards.sql`.
- Added campus/community support to player profiles.
- Made `/community/leaderboard` a public-safe endpoint with validation for:
  - game slug
  - city
  - campus/community
  - region
  - limit
- Added `/community/leaderboard/players/:userId` for public player ranking pages.
- Leaderboard rows expose only public-safe identity and aggregate stats:
  - username/display name
  - region/city/campus
  - game handle context
  - reputation, wins/losses, completed matches
  - completed tournaments, tournament wins, podium finishes
  - dispute/no-show penalties
- Public rows require public profile visibility, completed profile, active account status, and non-blocking moderation status.
- Added validator coverage for leaderboard filters.

## Completed In Community + Virality Phase C3

- Added public community highlight endpoints:
  - `GET /community/highlights`
  - `GET /community/winners/tournaments/:tournamentId`
  - `GET /community/winners/matches/:matchRoomId`
- Kept public result pages separate from private room/tournament detail endpoints so auth-only evidence and admin context remain protected.
- Public tournament winner pages are derived from:
  - settlement-pending or completed tournament states
  - approved standings/placements
  - public-safe host and champion identity fields
  - notable completed match summaries when available
- Public match winner pages are derived from:
  - admin-approved room result claims
  - room states already beyond dispute review
  - public-safe player identity only
- Prize/result wording remains conservative:
  - `Winner crowned`
  - `Prize reserved`
  - `Prize queued`
- No payout-completed claims, private evidence, or admin notes are exposed.
- Added validator coverage for highlight query and winner-page params.

## Completed In Community + Virality Phase C4

- No new API routes were required for this phase.
- Existing public-safe community endpoints now back the web app's OG metadata and image routes for:
  - leaderboard pages
  - highlights feed
  - tournament winner pages
  - room winner pages
- The API C3 privacy boundary remains the source of truth for shareable public cards:
  - no private evidence
  - no admin notes
  - no payout-completed claims
  - only approved/final-enough result states

## Completed In Community + Virality Phase C5

- Added migration `020_community_clans.sql`.
- Added persistent community clan domain tables:
  - `community_clans`
  - `community_clan_members`
- Added optional `community_clan_id` linkage on `tournament_entries` so future team tournament registrations can attach to a real clan identity instead of a free-text name only.
- Added public community clan endpoints:
  - `GET /community/clans`
  - `GET /community/clans/:clanIdOrSlug`
- Added authenticated captain self-service endpoints:
  - `GET /community/clans/mine`
  - `PUT /community/clans/mine`
- Public clan responses expose only moderation-safe fields:
  - clan identity and scene
  - captain public identity
  - active member roster
  - clan-linked tournament history
  - clan record and reputation signals
- Team tournament registration now auto-links a captain's persistent clan profile when one exists.
- Added request validation for clan filters, clan lookup, and captain clan upsert.

## Completed In Community + Virality Phase C6

- Added migration `021_community_referrals.sql`.
- Added first-class referral tables:
  - `community_referral_codes`
  - `community_referrals`
  - `community_referral_events`
- Added automatic referral-code creation for player accounts when needed.
- Added signup attribution for both:
  - credentials registration
  - Google registration
- Added abuse-resistant referral rules:
  - no self-referrals
  - one referral record per referred user
  - reward holds when referrer or referred account is under moderation review
- Added progress-based non-money reward issuance from real platform actions:
  - profile readiness
  - primary game account present
  - first meaningful room/tournament activity
- Added authenticated referral program endpoint:
  - `GET /community/referrals/me`
- Referral reward state now refreshes from existing product workflows:
  - profile update
  - game-account update
  - match-room create/join
  - tournament registration
- Added validator coverage for referral payloads on auth requests.

## Completed In Community + Virality Phase C7

- Added migration `022_community_announcements.sql`.
- Added first-class announcement model:
  - `community_announcements`
- Added announcement enums/validation for:
  - scope
  - category
  - priority
  - status
- Added community announcement API routes:
  - `GET /community/announcements`
  - `GET /community/announcements/:announcementId`
  - `GET /community/announcements/manage`
  - `POST /community/announcements`
  - `PATCH /community/announcements/:announcementId`
  - `POST /community/announcements/:announcementId/publish`
  - `POST /community/announcements/:announcementId/archive`
- Reused tournament host permissions for creator/co-host announcement publishing:
  - platform announcements stay operator-only
  - tournament announcements allow creator/co-host event management
  - sponsor access does not bypass event-management permission
- Added publish-time fanout behavior:
  - public activity feed item for published announcements
  - in-app tournament notifications to registered captains for tournament-scoped announcements
- Kept public reads strict:
  - only published announcements are public
  - draft/archive management requires authenticated operator or tournament-host access
  - tournament announcement scope must attach to a real tournament

## Community + Virality Phase C7 Verification

- `npm run typecheck`
- `npm test -- src/validators/communityValidator.test.ts`
- `npm run lint`
- `npm run build`
- `npm run db:migrate`

## Completed In Community + Virality Phase C8

- Added migration `023_community_livestream_links.sql`.
- Added first-class livestream table:
  - `community_livestream_links`
- Added provider-safe livestream API routes:
  - `GET /community/livestreams`
  - `GET /community/livestreams/view`
  - `GET /community/livestreams/manage`
  - `POST /community/livestreams`
  - `PATCH /community/livestreams/:livestreamId`
  - `POST /community/livestreams/:livestreamId/archive`
- Added provider-aware sanitization and embed policy:
  - YouTube links generate deterministic embed URLs
  - Twitch, Facebook, TikTok, Kick, and generic HTTPS remain external-link-safe unless embed safety is certain
  - provider/domain mismatches are rejected
- Added target-aware permission rules:
  - tournament livestreams require operator or creator/co-host event-management access
  - match livestreams allow operators, room creators, and linked tournament hosts
- Added access-aware reads so `participants` visibility can be shown to permitted viewers without leaking to everyone.

## Community + Virality Phase C8 Verification

- `npm run typecheck`
- `npm test -- src/validators/communityValidator.test.ts`
- `npm run lint`
- `npm run build`
- `npm run db:migrate`
- `npm run db:verify`
- `npm run launch:check`

## Next Instruction

```text
Go ahead with Skill Rooms Community + Virality Engine, Phase C9: Social Proof Dashboard.
```

## Completed In Community + Virality Phase C9

- Added public social-proof endpoint:
  - `GET /community/social-proof`
- Added live social-proof aggregation for honest public metrics:
  - rooms created
  - matches completed
  - tournaments hosted
  - winners crowned
  - disputes resolved
  - active players
  - clans created
  - tournament and match check-ins
- Added truthful settlement visibility:
  - prize reservation count and reserved value
  - payout queue count and queued value
  - refund queue count and queued value
- Locked verified payout completion metrics behind an explicit provider gate:
  - `verified_payout_metrics_enabled = false`
  - completed payout count/value remain unavailable until Kora-approved reconciliation exists
- Added API-side numeric normalization so bigint-backed aggregates stay consistent in public responses.

## Community + Virality Phase C9 Verification

- `npm run typecheck`
- `npm run lint`
- `npm run build`
- `npm run launch:check`

## Completed In Community + Virality Phase C10

- Verified the community share surfaces stay mobile-friendly and truthful.
- Added missing OG image coverage for community pages that already published social metadata contracts:
  - `/community/proof/opengraph-image`
  - `/community/announcements/opengraph-image`
  - `/community/announcements/[announcementId]/opengraph-image`
- Confirmed the public shareable routes stay privacy-safe and do not expose evidence, admin notes, or premature payout-completion claims.

## Community + Virality Phase C10 Verification

- `npm run build`
- `npm run launch:check`
- live smoke for shareable pages and OG image routes

## Track Status

Community + Virality is complete through C10. New growth/community work should be planned as a fresh track.

## Completed In Legal + Product Policy Pack

- Added platform policy documentation at:
  - `docs/legal-product-policy-pack.md`
- Recorded the operational policy boundaries the API must continue to enforce:
  - skill-based competition posture
  - 18+ participation baseline
  - reserved vs queued vs completed money-state separation
  - role-scoped evidence and moderation access
  - no public payout-completed claims before provider-approved reconciliation

## Legal + Product Policy Pack Verification

- documentation review
- existing API launch boundary remains unchanged

## Completed In UI/Auth Polish + Email Readiness Pass

- Added optional Resend-backed notification email delivery support.
- Added API env support for:
  - `RESEND_API_KEY`
  - `RESEND_FROM_EMAIL`
  - `RESEND_REPLY_TO_EMAIL`
- Kept email delivery gated so it only runs when:
  - provider env is configured
  - the user has email notifications enabled
  - the notification category matches user preferences
- Wired post-commit email scheduling into the current in-app notification flow for:
  - room invites
  - invite responses
  - tournament host access
  - tournament registration and check-in
  - match-ready/result/payout/refund tournament notifications
  - tournament announcement fanout

## UI/Auth Polish + Email Readiness Verification

- `npm install resend`
- `npm run typecheck`
- `npm run lint`
- `npm run build`
- `npm run launch:check`

## Completed In Messaging Batch 11: Notifications + Control

- Added per-channel and DM notification levels: everything, mentions only, or nothing.
- Added opt-in browser/mobile push subscriptions and VAPID-backed message delivery.
- Added channel slow mode with server-enforced cooldowns and a visible client countdown.
- Added temporary moderator lockdowns with reasons, expiry, realtime updates, and member-facing timers.
- Added a signed-in blocked-user management surface with unblock support.
- Hardened pinned-message jumps to center the exact message inside the chat viewport on mobile and desktop.

## Messaging Batch 11 Verification

- `npm run db:migrate`
- `npm run typecheck`
- `npm run build`
- authenticated mobile browser QA for settings and pinned-message jumps
