# Tournament Engine Phase 1

Skill Rooms tournament support is a first-class domain, not a bracket widget. Phase 1 establishes the product blueprint, persistent schema, and server-owned lifecycle that later API/UI phases must build on. The product stance is: support the full tournament universe in the architecture now; later phases may sequence UI and automation work, but the core model must not assume a tiny single-elimination V1.

## Product Scope

The tournament engine must support:

- 1v1 wager rooms and free rooms.
- Solo and team entries.
- Single elimination, double elimination, round robin, Swiss, group-stage playoffs, leagues, seasons, free-for-all, leaderboard, race, time trial, and grand prix events.
- Free entry, paid entry, and sponsored prize pools.
- Participant-funded, sponsor-funded, platform-bonus, and hybrid prize pools.
- Winner-takes-all, top-2/top-3 splits, custom fixed payouts, and custom percentage payouts.
- Standard win/loss scoring, cumulative scoring, points, and placement-based scoring.
- Manual/semi-manual funding, settlement, refunds, and commission accounting.
- Admin-reviewed evidence, disputes, no-shows, forfeits, and disqualifications.
- Multiple games and platforms through the existing `games` and `match_rulesets` catalog.

External payment automation stays adapter-based and out of Phase 1. Tournament money state is still modeled explicitly so manual operations, later Kora/bank providers, reconciliation, and audit trails can plug in without replacing the domain.

## Domain Model

Core tables added in migration `011_tournament_engine_phase_1.sql`:

- `tournaments`: event header, game/ruleset, format, entry type, fee/prize policy, registration windows, lifecycle status, and metadata.
- `tournament_state_events`: append-only tournament lifecycle timeline.
- `tournament_entries`: solo/team registration records with seed, check-in, funding, and disqualification state.
- `tournament_entry_members`: roster members for team events and solo entries.
- `tournament_stages`: format-specific containers such as group stage, bracket, Swiss rounds, league season, or finals.
- `tournament_rounds`: ordered rounds within a stage.
- `tournament_matches`: tournament match shell that may link to a `match_rooms` row for funding/evidence/result/settlement workflows.
- `tournament_match_sides`: competitors, score, result, and winner flags per tournament match.
- `tournament_standings`: derived/manual standings by stage.
- `tournament_prize_contributions`: participant entry money, sponsor contributions, platform bonuses, and manual prize-pool adjustments.
- `tournament_prize_allocations`: planned/manual prize obligations by rank or entry.

Phase T2 adds the API foundation:

- `GET /tournaments`
- `POST /tournaments`
- `GET /tournaments/:id`
- `POST /tournaments/:id/transitions`

Create and transition routes require moderator-or-higher access. List and detail routes require a signed-in Skill Rooms account.

The existing `match_rooms` domain remains the authority for individual match evidence, result review, disputes, holds, settlement, and refunds. Tournament matches link to rooms when an actual playable room is created.

## Lifecycle

Tournament statuses:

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

Allowed transitions are implemented in `src/services/tournamentStateMachine.ts`.

Lifecycle principles:

- Clients request actions; the API owns transitions.
- Every transition must write a `tournament_state_events` row.
- Admin review states are explicit because tournaments can involve many match rooms and multiple evidence/result decisions.
- `cancelled` means the event was stopped before completion and may require refunds.
- `voided` means the event record remains for audit but competitive outcome is invalid.
- `settlement_pending` means results are accepted and prize/refund/commission operations are ready for manual processing.

## Format Strategy

Format-specific behavior belongs in services that generate stages, rounds, matches, pairings, and standings from the same schema.

- Single elimination: one bracket stage; losing side exits.
- Double elimination: winners and losers bracket stages or one bracket stage with `bracket_side` metadata; grand final can be a final stage.
- Round robin: group stages with standings sorted by configured tie-breakers.
- Swiss: repeated rounds generated from standings and prior pairings.
- League/season: long-running stage with scheduled rounds and standings.
- Cumulative scoring: match sides and standings store numeric scores/points while format settings define scoring and tie-break rules.
- Free-for-all/leaderboard/racing formats: event standings and scoring modes carry the competitive result without forcing a two-player bracket shape.

This keeps Phase 1 broad enough for the full tournament universe. Implementation can still be sequenced, but future formats should extend services/UI around this schema instead of replacing it.

## Admin And Money Rules

- Paid tournament entry funding should reuse the manual funding/ledger discipline already used by match rooms.
- Prize-pool sources are explicit: `participant_entries`, `sponsor_contribution`, `platform_bonus`, and `manual_adjustment`.
- Prize distribution is explicit on the tournament: winner-takes-all, top-2 split, top-3 split, custom fixed, or custom percentage.
- Prize allocations are explicit records before payout execution.
- Settlement, refund, and payout automation should stay behind provider adapters.
- Admin decisions must be auditable through state events, match result reviews, moderation actions, and future tournament review records.
- Evidence should continue to use match-room evidence for individual matches; future tournament-level evidence can be added without weakening the existing result review workflow.

## Next Implementation Phases

Recommended order:

1. Tournament API read/create endpoints with validation and role rules.
2. Registration and roster management, including profile/game-account readiness checks.
3. Admin stage/round/match generation for single elimination and round robin first.
4. Tournament match-room creation and linkage.
5. Admin tournament console for registration, seeding, evidence review, disputes, standings, and settlement.
6. Swiss, double-elimination, league scheduling, and advanced tie-breaker engines.
