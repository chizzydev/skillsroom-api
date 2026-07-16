import { dbPool } from "../../config/db.js";
import type {
  EvidenceItemType,
  MatchEvidenceItem,
  MatchResultClaim,
  MatchResultResponse,
  MatchResultReview,
  ResultClaimStatus,
  ResultResponseType,
  ResultReviewDecision
} from "../../types/domain.js";
import type { Queryable } from "../dbTypes.js";

export type EvidenceInput = {
  evidenceType: EvidenceItemType;
  uri?: string;
  title?: string;
  notes?: string;
};

export const resultQueries = {
  createClaim: async (
    input: {
      matchRoomId: string;
      claimantParticipantId: string;
      claimantUserId: string;
      claimedWinnerParticipantId: string;
      claimedWinnerUserId: string;
      scoreSummary?: string | null;
      note?: string;
    },
    db: Queryable
  ): Promise<MatchResultClaim> => {
    const result = await db.query<MatchResultClaim>(
      `INSERT INTO match_result_claims (
         match_room_id,
         claimant_participant_id,
         claimant_user_id,
         claimed_winner_participant_id,
         claimed_winner_user_id,
         score_summary,
         note,
         opponent_response_due_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + INTERVAL '24 hours')
       RETURNING *`,
      [
        input.matchRoomId,
        input.claimantParticipantId,
        input.claimantUserId,
        input.claimedWinnerParticipantId,
        input.claimedWinnerUserId,
        input.scoreSummary ?? "",
        input.note ?? null
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Result claim creation failed.");
    return row;
  },

  createEvidenceItem: async (
    input: {
      matchRoomId: string;
      resultClaimId?: string;
      submittedByUserId: string;
      participantId?: string;
      evidenceType: EvidenceItemType;
      uri?: string;
      title: string;
      notes?: string;
      metadata?: Record<string, unknown>;
    },
    db: Queryable
  ): Promise<MatchEvidenceItem> => {
    const result = await db.query<MatchEvidenceItem>(
      `INSERT INTO match_evidence_items (
         match_room_id,
         result_claim_id,
         submitted_by_user_id,
         participant_id,
         evidence_type,
         uri,
         title,
         notes,
         metadata
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
       RETURNING *`,
      [
        input.matchRoomId,
        input.resultClaimId ?? null,
        input.submittedByUserId,
        input.participantId ?? null,
        input.evidenceType,
        input.uri ?? null,
        input.title,
        input.notes ?? null,
        JSON.stringify(input.metadata ?? {})
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Evidence item creation failed.");
    return row;
  },

  listClaimsForRoom: async (matchRoomId: string, db: Queryable = dbPool): Promise<MatchResultClaim[]> => {
    const result = await db.query<MatchResultClaim>(
      `SELECT * FROM match_result_claims
       WHERE match_room_id = $1
       ORDER BY created_at DESC`,
      [matchRoomId]
    );
    return result.rows;
  },

  listClaims: async (status?: ResultClaimStatus, db: Queryable = dbPool): Promise<MatchResultClaim[]> => {
    const result = await db.query<MatchResultClaim>(
      `SELECT * FROM match_result_claims
       WHERE ($1::result_claim_status IS NULL OR status = $1)
       ORDER BY created_at DESC
       LIMIT 100`,
      [status ?? null]
    );
    return result.rows;
  },

  findClaimForUpdate: async (claimId: string, db: Queryable): Promise<MatchResultClaim | null> => {
    const result = await db.query<MatchResultClaim>(
      "SELECT * FROM match_result_claims WHERE id = $1 FOR UPDATE",
      [claimId]
    );
    return result.rows[0] ?? null;
  },

  updateClaimStatus: async (
    claimId: string,
    status: ResultClaimStatus,
    db: Queryable,
    resolvedByUserId?: string,
    resolutionNote?: string
  ): Promise<MatchResultClaim> => {
    const result = await db.query<MatchResultClaim>(
      `UPDATE match_result_claims
       SET status = $2,
           resolved_by_user_id = COALESCE($3, resolved_by_user_id),
           resolved_at = CASE WHEN $3 IS NULL THEN resolved_at ELSE NOW() END,
           resolution_note = COALESCE($4, resolution_note),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [claimId, status, resolvedByUserId ?? null, resolutionNote ?? null]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Result claim update failed.");
    return row;
  },

  markOpponentResponseOverdue: async (
    claimId: string,
    db: Queryable
  ): Promise<MatchResultClaim> => {
    const result = await db.query<MatchResultClaim>(
      `UPDATE match_result_claims
       SET opponent_response_overdue_at = COALESCE(opponent_response_overdue_at, NOW()),
           updated_at = NOW()
       WHERE id = $1
         AND status = 'submitted'
         AND opponent_response_due_at IS NOT NULL
         AND opponent_response_due_at <= NOW()
       RETURNING *`,
      [claimId]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Result claim overdue update failed.");
    return row;
  },

  markOpponentResponseReminderSent: async (
    claimId: string,
    db: Queryable
  ): Promise<MatchResultClaim> => {
    const result = await db.query<MatchResultClaim>(
      `UPDATE match_result_claims
       SET opponent_response_reminder_sent_at = COALESCE(opponent_response_reminder_sent_at, NOW()),
           updated_at = NOW()
       WHERE id = $1
         AND status = 'submitted'
         AND opponent_response_due_at IS NOT NULL
         AND opponent_response_due_at > NOW()
       RETURNING *`,
      [claimId]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Result claim reminder update failed.");
    return row;
  },

  listDueSubmittedClaims: async (limit: number, db: Queryable = dbPool): Promise<MatchResultClaim[]> => {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const result = await db.query<MatchResultClaim>(
      `SELECT *
       FROM match_result_claims
       WHERE status = 'submitted'
         AND opponent_response_due_at IS NOT NULL
         AND opponent_response_due_at <= NOW()
         AND opponent_response_overdue_at IS NULL
       ORDER BY opponent_response_due_at ASC, created_at ASC
       LIMIT $1`,
      [safeLimit]
    );
    return result.rows;
  },

  createResponse: async (
    input: {
      resultClaimId: string;
      responderParticipantId: string;
      responderUserId: string;
      response: ResultResponseType;
      note?: string;
    },
    db: Queryable
  ): Promise<MatchResultResponse> => {
    const result = await db.query<MatchResultResponse>(
      `INSERT INTO match_result_responses (
         result_claim_id,
         responder_participant_id,
         responder_user_id,
         response,
         note
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        input.resultClaimId,
        input.responderParticipantId,
        input.responderUserId,
        input.response,
        input.note ?? null
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Result response creation failed.");
    return row;
  },

  findResponseForParticipant: async (
    resultClaimId: string,
    participantId: string,
    db: Queryable = dbPool
  ): Promise<MatchResultResponse | null> => {
    const result = await db.query<MatchResultResponse>(
      `SELECT *
       FROM match_result_responses
       WHERE result_claim_id = $1
         AND responder_participant_id = $2
       LIMIT 1`,
      [resultClaimId, participantId]
    );
    return result.rows[0] ?? null;
  },

  listResponsesForRoom: async (matchRoomId: string, db: Queryable = dbPool): Promise<MatchResultResponse[]> => {
    const result = await db.query<MatchResultResponse>(
      `SELECT rr.*
       FROM match_result_responses rr
       JOIN match_result_claims rc ON rc.id = rr.result_claim_id
       WHERE rc.match_room_id = $1
       ORDER BY rr.created_at ASC`,
      [matchRoomId]
    );
    return result.rows;
  },

  createReview: async (
    input: {
      resultClaimId: string;
      decision: ResultReviewDecision;
      winnerParticipantId?: string;
      actorUserId: string;
      note?: string;
      metadata?: Record<string, unknown>;
    },
    db: Queryable
  ): Promise<MatchResultReview> => {
    const result = await db.query<MatchResultReview>(
      `INSERT INTO match_result_reviews (
         result_claim_id,
         decision,
         winner_participant_id,
         actor_user_id,
         note,
         metadata
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING *`,
      [
        input.resultClaimId,
        input.decision,
        input.winnerParticipantId ?? null,
        input.actorUserId,
        input.note ?? null,
        JSON.stringify(input.metadata ?? {})
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Result review creation failed.");
    return row;
  },

  listReviewsForRoom: async (matchRoomId: string, db: Queryable = dbPool): Promise<MatchResultReview[]> => {
    const result = await db.query<MatchResultReview>(
      `SELECT rv.*
       FROM match_result_reviews rv
       JOIN match_result_claims rc ON rc.id = rv.result_claim_id
       WHERE rc.match_room_id = $1
       ORDER BY rv.created_at ASC`,
      [matchRoomId]
    );
    return result.rows;
  },

  listEvidenceForRoom: async (matchRoomId: string, db: Queryable = dbPool): Promise<MatchEvidenceItem[]> => {
    const result = await db.query<MatchEvidenceItem>(
      `SELECT * FROM match_evidence_items
       WHERE match_room_id = $1
       ORDER BY created_at ASC`,
      [matchRoomId]
    );
    return result.rows;
  }
};
