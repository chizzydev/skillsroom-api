# Skill Rooms Community + Virality Blueprint

Last updated: 2026-06-02

Community + Virality is the next product track after the tournament engine. The API goal is to expose public, truthful, moderation-safe community data without reopening tournament architecture or automating payment claims before Kora/payment-provider approval.

## API Product Goal

The API should support public and semi-public surfaces for:

- public leaderboards
- winner pages
- tournament highlights
- clan/team profiles
- referral attribution
- community announcements
- social proof metrics
- livestream links

All public data must be derived from approved room/tournament state, public profile visibility, and moderation-safe records.

## Public Data Contracts

### Leaderboards

API should eventually expose leaderboard data by:

- game
- city
- state/region
- campus/community
- player/team mode
- time window

Ranking inputs should include:

- completed approved matches
- approved tournament placements
- wins/losses/draws
- points
- no-show/dispute penalties
- reputation/trust safeguards

### Winner Pages

Winner records must be derived from:

- approved match result
- completed tournament standings
- prize allocation/reservation where applicable
- public profile/team visibility

Payment wording must remain conservative before Kora:

- allowed: `Prize reserved`, `Prize queued`, `Winner crowned`
- blocked until verified: `Paid out`, `Withdrawn`, `Cash received`

### Tournament Highlights

Highlights should be publishable only from:

- completed tournaments
- operator-approved result states
- non-disputed records
- moderation-safe players/teams

### Clan/Team Profiles

API will need a team/clan model separate from match-room participants:

- team profile
- members
- captain/admin roles
- public status
- game focus
- record and tournament history
- invite/apply flow
- moderation state

### Referral System

Referral APIs should support:

- referral code/link creation
- attribution on registration
- reward eligibility status
- abuse review state
- non-money reward types before payment approval

Referral rewards should not become cash/payout rewards until compliance and provider direction are confirmed.

### Community Announcements

Announcements should include:

- platform scope
- tournament scope
- host/creator scope
- publish/unpublish state
- priority
- optional game/tournament reference
- moderation audit trail

### Livestream Links

Livestream fields should support:

- provider
- URL
- display label
- tournament/match linkage
- operator approval status

Embeds should be validated allowlist-first. Unsafe links should be stored as external links only.

## Social Proof Rules

Safe now:

- matches completed
- tournaments hosted
- winners crowned
- rooms created
- disputes resolved
- players registered
- clans created
- entries checked in

Use caution:

- `Prize reserved`
- `Payout queued`
- `Refund queued`

Do not expose until payment approval and reconciliation are ready:

- `NGN X paid out`
- `NGN X withdrawn`
- `NGN X earned`
- `instant payout`
- `guaranteed cashout`

## Privacy + Moderation Requirements

API public endpoints must not expose:

- emails
- phone numbers
- bank details
- private evidence URLs
- admin notes
- hidden risk flags
- unresolved disputes as final results
- internal risk-rule triggers

API must support moderation controls to:

- hide public profiles
- suppress leaderboard rows
- unpublish highlights
- remove announcements
- hold referral rewards
- hide livestream links
- mark public result pages under review

## Suggested Data Model Areas

Future migrations may add:

- `community_public_metrics`
- `community_announcements`
- `community_referrals`
- `community_referral_events`
- `clans`
- `clan_members`
- `public_highlights`
- `public_share_events`
- `livestream_links`

Where possible, public pages should be computed from existing match/tournament tables before adding duplicate stores.

## Implementation Roadmap

| Phase | Name | Status | What It Means |
|---|---|---:|---|
| C1 | Public Community Blueprint | Done | Define public data contracts, social-proof rules, privacy/moderation boundaries, and roadmap. |
| C2 | Public Leaderboards | Done | Public game/city/campus leaderboard endpoint, player ranking endpoint, campus profile field, safe ranking score, and aggregate match/tournament stats. |
| C3 | Winner Pages + Highlights | Done | Public tournament highlight feed, tournament champion page, match winner page, and approved-result summaries with no private evidence leakage. |
| C4 | Public Share Cards | Done | Metadata-friendly public tournament, winner, room-result, and leaderboard share surfaces with generated OG card endpoints on the web app. |
| C5 | Clan/Team Profiles | Done | Clan schema, captain membership, public profile pages, captain self-service management, and future tournament-entry linkage. |
| C6 | Referral System | Done | Referral codes, signup attribution, progress-based non-money rewards, and moderation-safe reward holds. |
| C7 | Community Announcements | Done | Announcement schema, routes, tournament-host/operator controls, public feed, and tournament update publishing. |
| C8 | Livestream/Embed Support | Done | Safe livestream link model, provider-aware embeds, participant-safe visibility, and tournament/match linkage. |
| C9 | Social Proof Dashboard | Done | Public metrics endpoint with strict truthfulness, queue/reservation totals, and verified-payout claims locked behind provider approval. |
| C10 | Mobile + Viral QA | Done | Share-friendly metadata/image support verified for mobile/community pages with no private data leakage. |

## Quality Bar

- Public APIs must be truth-first.
- No fake counts.
- No private evidence exposure.
- No payout-completed claims before payment confirmation.
- No unresolved disputes presented as final.
- Moderation must be able to remove public surfaces quickly.

## Track Status

The Community + Virality roadmap is complete through C10. Further work should be scheduled as a new track rather than silently extending this one.
