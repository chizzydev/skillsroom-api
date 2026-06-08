# Domain Model

## Core Areas

- Accounts and identity.
- Match rooms and participants.
- Manual funding and ledger.
- Evidence and result review.
- Disputes and admin decisions.
- Settlement, payout, refund, and reversal.
- Audit, security, and risk.
- Tournament engine.

## Phase 2 Tables

- `app_users`: local product mirror of authenticated users.
- `team_members`: owner/admin/support/moderator access. Exactly one platform owner is allowed.
- `team_invites`: invite-based team onboarding. Owner role is intentionally not inviteable.
- `games`: supported game lanes.
- `match_rulesets`: rules and evidence requirements by game.
- `match_rooms`: room-level state, entry amount, commission, and ruleset.
- `match_participants`: two-player slot model for V1 rooms.
- `match_state_events`: append-only status timeline.
- `domain_events`: generic event stream for future projections.
- `player_profiles`: player identity, visibility, age confirmation, and reputation counters.
- `user_game_accounts`: game-specific handles, primary account marker, verification status.
- `user_risk_flags`: admin-visible risk markers for duplicate accounts, disputes, no-shows, or abuse patterns.

## Match State Machine

```text
draft
open
awaiting_funding
funding_review
funded
active
awaiting_results
under_review
disputed
settlement_pending
completed
cancelled
refunded
voided
```

Current Phase 0 implementation lives in `src/services/matchStateMachine.ts`.

Phase 2 persists transitions through `src/services/matchRoomService.ts`. Status changes lock the room row, validate the transition, update the room, and write a `match_state_events` row in one transaction.

Phase 5 adds the first product room flow:

- creator creates a `draft` room
- creator or operator opens it
- opponent joins by room code
- room moves to `awaiting_funding`
- timeline reads include room, participants, and state events

Room creation and joining require a completed player profile before any match-room mutation succeeds.

## Ownership Model

The product has exactly one platform owner:

- role: `owner`
- `is_platform_owner = true`
- `ownership_percentage = 100`

Other team members are invited as `support`, `moderator`, or `admin`. They can help with operations, but they are not equal to the owner.

## Player Identity Model

Profiles are separate from auth. Auth proves who signed in; profile data proves how they participate in rooms.

Profile completion currently requires:

- username
- age confirmation
- at least one primary non-disabled game account

COD Mobile handles live in `user_game_accounts` so players can update game identity without changing login/auth identity.

## Ledger Rule

Money movement must be modeled with immutable entries. Manual transfer approval is still a money event and must create ledger entries in Phase 6.

Phase 6 implements this rule with `ledger_entries`. Approval of manual funding writes a balanced transaction:

- debit `platform_cash`
- credit `match_escrow`

Ledger rows are append-only. The database blocks update and delete operations with a trigger.

## Manual Funding Model

Players submit transfer details against their room participant slot. Operators review those submissions through `manual_funding_reviews`.

Funding state currently works like this:

- participant submits exact entry amount
- participant `funding_status` becomes `submitted`
- room moves to `funding_review`
- operator approves and ledger entries are written
- participant `funding_status` becomes `approved`
- room moves to `funded` once both participants are approved

Rejected submissions set participant funding to `rejected` and can move the room back to `awaiting_funding`.

## Result Review Model

Phase 7 stores result review as structured claims rather than a single winner field.

Core tables:

- `match_result_claims`: score claim, claimant, claimed winner, resolution state
- `match_evidence_items`: screenshots, videos, links, or note-only evidence
- `match_result_responses`: opponent agreement or dispute
- `match_result_reviews`: moderator/admin decisions

Result flow:

- active room receives a result claim
- evidence is attached to the claim
- room moves toward `under_review`
- opponent can agree or dispute
- admin review can approve, reject, mark disputed, or void
- approved result moves the room to `settlement_pending`

Phase 8 must consume `settlement_pending` rooms to reserve commission, create payout/refund records, and complete money movement.

## Settlement And Refund Model

Phase 8 adds manual settlement queues. It still does not move money automatically through a bank provider.

Settlement tables:

- `match_settlements`: reserved settlement math and winner identity
- `match_payouts`: manual winner payout queue
- `match_refunds`: manual refund queue

Settlement reservation:

- consumes a `settlement_pending` room
- requires an admin-approved result claim
- calculates gross pool, commission, and payout
- moves escrow into `player_receivable` and `commission_revenue`

Payout completion:

- requires a real external payout reference
- moves `player_receivable` out through `platform_cash`
- can move the room to `completed`

Refund reservation:

- creates refund rows for approved-funded participants
- moves escrow into `refund_liability`

Refund completion:

- requires a real external refund reference
- moves `refund_liability` out through `platform_cash`
- marks the participant funding as `refunded`

## Risk And Moderation Model

Phase 9 adds first-class moderation records:

- `user_risk_flags`: player-specific risk signals
- `moderation_actions`: audit trail for notes, warnings, restrictions, suspensions, bans, room holds, and hold releases
- `room_moderation_holds`: active room-level blocks that operators must resolve before sensitive decisions
- `app_users.moderation_status`: clear, watchlisted, restricted, suspended, or banned

Risk flags can be created by moderators. Account restrictions, suspensions, and bans require admin step-up.

## Notifications And Community Model

Phase 10 adds in-app community primitives:

- `user_notifications`: private user inbox
- `notification_preferences`: per-user notification switches
- `room_invites`: room invitations and responses
- `activity_feed_items`: public/community activity stream

Leaderboard data is derived from public or room-visible `player_profiles`, ordered by reputation, wins, and completed matches.

External email/SMS is intentionally not active yet; those channels are preference fields only until a provider is approved.

## Tournament Engine Model

Phase 1 adds a first-class tournament domain for competitive events beyond 1v1 rooms.

Core tables:

- `tournaments`: event header, game/ruleset, format, entry policy, prize policy, registration windows, and lifecycle status.
- `tournament_state_events`: append-only lifecycle timeline.
- `tournament_entries`: solo/team registrations, seed, check-in, funding, withdrawal, and disqualification state.
- `tournament_entry_members`: roster membership for team and solo entries.
- `tournament_stages`: bracket, group, Swiss, league, and finals containers.
- `tournament_rounds`: ordered rounds within each stage.
- `tournament_matches`: tournament match shell that can link to a `match_rooms` record.
- `tournament_match_sides`: competitors, score, winner, and result state.
- `tournament_standings`: ranking/points/tie-breaker records.
- `tournament_prize_contributions`: participant entry money, sponsor contributions, platform bonuses, and manual prize-pool adjustments.
- `tournament_prize_allocations`: planned/manual prize obligations by rank or winner entry.

Tournament formats:

- `single_elimination`
- `double_elimination`
- `round_robin`
- `swiss`
- `group_stage_playoffs`
- `league`
- `season`
- `free_for_all`
- `leaderboard`
- `race`
- `time_trial`
- `grand_prix`

Tournament money and scoring policy:

- prize sources: `participant_entries`, `sponsor_contribution`, `platform_bonus`, `manual_adjustment`
- prize distribution: `winner_take_all`, `top_2_split`, `top_3_split`, `custom_fixed`, `custom_percentage`
- scoring modes: `match_win_loss`, `cumulative_score`, `points`, `placement`

Tournament lifecycle:

```text
draft
published
registration_open
registration_locked
seeding
in_progress
awaiting_results
under_review
disputed
settlement_pending
completed
cancelled
voided
```

`src/services/tournamentStateMachine.ts` owns the allowed transitions. Individual tournament matches should reuse `match_rooms` for funding, evidence, result review, disputes, settlement, refunds, moderation holds, and auditability.

See `docs/tournament-engine-phase-1.md` for the product blueprint and implementation boundaries.

Phase T2 adds the first tournament API routes:

- `GET /tournaments`
- `POST /tournaments`
- `GET /tournaments/:id`
- `POST /tournaments/:id/transitions`
