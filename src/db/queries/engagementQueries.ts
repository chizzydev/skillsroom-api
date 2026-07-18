import { dbPool } from "../../config/db.js";
import type { Queryable } from "../dbTypes.js";

export type LadderPeriod = "daily" | "weekly";

export type PlayerLadderRow = {
  rank: number;
  user_id: string;
  username: string | null;
  display_name: string | null;
  city: string | null;
  region: string | null;
  game_slug: string;
  game_name: string;
  wins: number;
  matches_played: number;
  score: number;
};

export type PlayerMissionProgress = {
  profile_complete: boolean;
  completed_matches: number;
  tournament_entries: number;
  verified_match_wins: number;
  invites_sent: number;
};

export const engagementQueries = {
  listLadder: async (
    input: {
      period: LadderPeriod;
      gameSlug?: string;
      city?: string;
      limit?: number;
    },
    db: Queryable = dbPool
  ): Promise<PlayerLadderRow[]> => {
    const limit = Math.min(Math.max(input.limit ?? 10, 1), 50);
    const periodStart =
      input.period === "daily"
        ? "date_trunc('day', NOW())"
        : "date_trunc('week', NOW())";

    const result = await db.query<PlayerLadderRow>(
      `WITH verified_matches AS (
         SELECT
           s.winner_user_id AS user_id,
           mr.game_id,
           COUNT(*)::int AS wins,
           COUNT(DISTINCT s.match_room_id)::int AS matches_played
         FROM match_settlements s
         INNER JOIN match_rooms mr ON mr.id = s.match_room_id
         WHERE s.status IN ('reserved', 'payout_pending', 'completed')
           AND s.reserved_at >= ${periodStart}
         GROUP BY s.winner_user_id, mr.game_id
       ),
       scored AS (
         SELECT
           vm.user_id,
           pp.username,
           pp.display_name,
           pp.city,
           pp.region,
           g.slug AS game_slug,
           g.name AS game_name,
           vm.wins,
           vm.matches_played,
           (vm.wins * 100 + vm.matches_played * 10 + COALESCE(pp.reputation_score, 1000) / 50)::int AS score
         FROM verified_matches vm
         INNER JOIN app_users u ON u.id = vm.user_id
         INNER JOIN player_profiles pp ON pp.user_id = vm.user_id
         INNER JOIN games g ON g.id = vm.game_id
         WHERE pp.visibility = 'public'
           AND pp.profile_completed_at IS NOT NULL
           AND u.status = 'active'
           AND COALESCE(u.moderation_status, 'clear') NOT IN ('restricted', 'suspended', 'banned')
           AND ($1::text IS NULL OR g.slug = $1)
           AND ($2::text IS NULL OR LOWER(COALESCE(pp.city, '')) = LOWER($2))
       )
       SELECT
         ROW_NUMBER() OVER (ORDER BY score DESC, wins DESC, matches_played DESC, username ASC)::int AS rank,
         *
       FROM scored
       ORDER BY rank ASC
       LIMIT $3`,
      [input.gameSlug ?? null, input.city ?? null, limit]
    );

    return result.rows;
  },

  missionProgress: async (userId: string, db: Queryable = dbPool): Promise<PlayerMissionProgress> => {
    const result = await db.query<PlayerMissionProgress>(
      `SELECT
         COALESCE(pp.profile_completed_at IS NOT NULL, FALSE) AS profile_complete,
         COALESCE(pp.completed_matches, 0)::int AS completed_matches,
         COALESCE(tournaments.count, 0)::int AS tournament_entries,
         COALESCE(match_wins.count, 0)::int AS verified_match_wins,
         COALESCE(invites.count, 0)::int AS invites_sent
       FROM app_users u
       LEFT JOIN player_profiles pp ON pp.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS count
         FROM tournament_entries
         WHERE captain_user_id = u.id
           AND status IN ('registered', 'checked_in', 'seeded', 'active', 'eliminated')
       ) tournaments ON TRUE
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS count
         FROM match_settlements
         WHERE winner_user_id = u.id
           AND status IN ('reserved', 'payout_pending', 'completed')
       ) match_wins ON TRUE
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS count
         FROM room_invites
         WHERE inviter_user_id = u.id
       ) invites ON TRUE
       WHERE u.id = $1`,
      [userId]
    );

    return result.rows[0] ?? {
      profile_complete: false,
      completed_matches: 0,
      tournament_entries: 0,
      verified_match_wins: 0,
      invites_sent: 0
    };
  }
};
