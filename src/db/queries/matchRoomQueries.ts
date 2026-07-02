import { dbPool } from "../../config/db.js";
import type {
  JsonRecord,
  MatchParticipant,
  MatchParticipantSlot,
  MatchRoom,
  MatchRoomStatus,
  MatchStateEvent,
  TournamentMatchCheckIn
} from "../../types/domain.js";
import type { Queryable } from "../dbTypes.js";

export type CreateMatchRoomInput = {
  roomCode: string;
  gameId: string;
  rulesetId: string;
  createdByUserId: string;
  currency?: string;
  entryAmountMinor: number;
  commissionBps: number;
  title?: string;
  metadata?: JsonRecord;
  expiresAt?: Date;
};

export type CreateParticipantInput = {
  matchRoomId: string;
  userId: string;
  slot: MatchParticipantSlot;
  fundingStatus?: MatchParticipant["funding_status"];
  metadata?: JsonRecord;
};

export const matchRoomQueries = {
  listLobby: async (
    status?: MatchRoomStatus,
    actorUserId?: string,
    db: Queryable = dbPool
  ): Promise<Array<MatchRoom & { participant_count: number }>> => {
    const visibleStatuses = status
      ? [status]
      : ["open", "awaiting_funding", "funding_review", "funded", "active", "under_review", "disputed", "settlement_pending", "completed"];
    const result = await db.query<MatchRoom & { participant_count: number }>(
      `SELECT
         mr.*,
         COUNT(mp.id)::int AS participant_count
       FROM match_rooms mr
       LEFT JOIN match_participants mp
         ON mp.match_room_id = mr.id
        AND mp.participant_status = 'joined'
       WHERE mr.status = ANY($1::match_room_status[])
          OR ($2::uuid IS NOT NULL AND $3::boolean AND mr.created_by_user_id = $2 AND mr.status = 'draft')
       GROUP BY mr.id
       ORDER BY mr.created_at DESC
       LIMIT 50`,
      [visibleStatuses, actorUserId ?? null, !status]
    );

    return result.rows;
  },

  create: async (input: CreateMatchRoomInput, db: Queryable = dbPool): Promise<MatchRoom> => {
    const result = await db.query<MatchRoom>(
      `INSERT INTO match_rooms (
         room_code,
         game_id,
         ruleset_id,
         created_by_user_id,
         currency,
         entry_amount_minor,
         commission_bps,
         title,
         metadata,
         expires_at
       )
       VALUES ($1, $2, $3, $4, COALESCE($5, 'NGN'), $6, $7, $8, $9::jsonb, $10)
       RETURNING *`,
      [
        input.roomCode,
        input.gameId,
        input.rulesetId,
        input.createdByUserId,
        input.currency ?? null,
        input.entryAmountMinor,
        input.commissionBps,
        input.title ?? null,
        JSON.stringify(input.metadata ?? {}),
        input.expiresAt ?? null
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Match room creation failed.");
    return row;
  },

  findByIdForUpdate: async (id: string, db: Queryable): Promise<MatchRoom | null> => {
    const result = await db.query<MatchRoom>("SELECT * FROM match_rooms WHERE id = $1 FOR UPDATE", [id]);
    return result.rows[0] ?? null;
  },

  findByCodeForUpdate: async (roomCode: string, db: Queryable): Promise<MatchRoom | null> => {
    const result = await db.query<MatchRoom>(
      "SELECT * FROM match_rooms WHERE room_code = $1 FOR UPDATE",
      [roomCode.toUpperCase()]
    );
    return result.rows[0] ?? null;
  },

  findById: async (id: string, db: Queryable = dbPool): Promise<MatchRoom | null> => {
    const result = await db.query<MatchRoom>("SELECT * FROM match_rooms WHERE id = $1", [id]);
    return result.rows[0] ?? null;
  },

  updateStatus: async (
    id: string,
    toStatus: MatchRoomStatus,
    db: Queryable
  ): Promise<MatchRoom> => {
    const result = await db.query<MatchRoom>(
      `UPDATE match_rooms
       SET status = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, toStatus]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Match room status update failed.");
    return row;
  },

  createParticipant: async (
    input: CreateParticipantInput,
    db: Queryable = dbPool
  ): Promise<MatchParticipant> => {
    const result = await db.query<MatchParticipant>(
      `INSERT INTO match_participants (match_room_id, user_id, slot, funding_status, metadata)
       VALUES ($1, $2, $3, COALESCE($4, 'pending'::funding_status), $5::jsonb)
       RETURNING *`,
      [
        input.matchRoomId,
        input.userId,
        input.slot,
        input.fundingStatus ?? null,
        JSON.stringify(input.metadata ?? {})
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Match participant creation failed.");
    return row;
  },

  findParticipant: async (
    matchRoomId: string,
    userId: string,
    db: Queryable = dbPool
  ): Promise<MatchParticipant | null> => {
    const result = await db.query<MatchParticipant>(
      `SELECT * FROM match_participants
       WHERE match_room_id = $1 AND user_id = $2
       LIMIT 1`,
      [matchRoomId, userId]
    );

    return result.rows[0] ?? null;
  },

  findParticipantById: async (
    participantId: string,
    db: Queryable = dbPool
  ): Promise<MatchParticipant | null> => {
    const result = await db.query<MatchParticipant>(
      `SELECT * FROM match_participants
       WHERE id = $1
       LIMIT 1`,
      [participantId]
    );

    return result.rows[0] ?? null;
  },

  listParticipants: async (matchRoomId: string, db: Queryable = dbPool): Promise<MatchParticipant[]> => {
    const result = await db.query<MatchParticipant>(
      `SELECT * FROM match_participants
       WHERE match_room_id = $1
       ORDER BY slot ASC`,
      [matchRoomId]
    );
    return result.rows;
  },

  countJoinedParticipants: async (matchRoomId: string, db: Queryable = dbPool): Promise<number> => {
    const result = await db.query<{ count: string }>(
      `SELECT COUNT(*) AS count
       FROM match_participants
       WHERE match_room_id = $1
         AND participant_status = 'joined'`,
      [matchRoomId]
    );

    return Number.parseInt(result.rows[0]?.count ?? "0", 10);
  },

  createStateEvent: async (
    input: {
      matchRoomId: string;
      fromStatus: MatchRoomStatus | null;
      toStatus: MatchRoomStatus;
      actorUserId?: string;
      reason: string;
      metadata?: JsonRecord;
    },
    db: Queryable = dbPool
  ): Promise<MatchStateEvent> => {
    const result = await db.query<MatchStateEvent>(
      `INSERT INTO match_state_events (
         match_room_id,
         from_status,
         to_status,
         actor_user_id,
         reason,
         metadata
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING *`,
      [
        input.matchRoomId,
        input.fromStatus,
        input.toStatus,
        input.actorUserId ?? null,
        input.reason,
        JSON.stringify(input.metadata ?? {})
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Match state event creation failed.");
    return row;
  },

  listStateEvents: async (matchRoomId: string, db: Queryable = dbPool): Promise<MatchStateEvent[]> => {
    const result = await db.query<MatchStateEvent>(
      "SELECT * FROM match_state_events WHERE match_room_id = $1 ORDER BY created_at ASC",
      [matchRoomId]
    );
    return result.rows;
  },

  createTournamentMatchCheckIn: async (
    input: {
      tournamentId: string;
      tournamentMatchId: string;
      matchRoomId: string;
      participantId: string;
      userId: string;
      metadata?: JsonRecord;
    },
    db: Queryable = dbPool
  ): Promise<TournamentMatchCheckIn> => {
    const result = await db.query<TournamentMatchCheckIn>(
      `INSERT INTO tournament_match_check_ins (
         tournament_id,
         tournament_match_id,
         match_room_id,
         participant_id,
         user_id,
         metadata
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (tournament_match_id, user_id)
       DO UPDATE SET metadata = tournament_match_check_ins.metadata || EXCLUDED.metadata
       RETURNING *`,
      [
        input.tournamentId,
        input.tournamentMatchId,
        input.matchRoomId,
        input.participantId,
        input.userId,
        JSON.stringify(input.metadata ?? {})
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Tournament match check-in failed.");
    return row;
  },

  listTournamentMatchCheckIns: async (
    matchRoomId: string,
    db: Queryable = dbPool
  ): Promise<TournamentMatchCheckIn[]> => {
    const result = await db.query<TournamentMatchCheckIn>(
      `SELECT *
       FROM tournament_match_check_ins
       WHERE match_room_id = $1
       ORDER BY checked_in_at ASC`,
      [matchRoomId]
    );
    return result.rows;
  }
};
