import { dbPool } from "../../config/db.js";
import type {
  MatchPayout,
  MatchRefund,
  MatchSettlement,
  PayoutStatus,
  RefundStatus,
  SettlementStatus
} from "../../types/domain.js";
import type { Queryable } from "../dbTypes.js";

export const settlementQueries = {
  createSettlement: async (
    input: {
      matchRoomId: string;
      resultClaimId: string;
      winnerParticipantId: string;
      winnerUserId: string;
      currency: string;
      grossPoolMinor: number;
      commissionBps: number;
      commissionMinor: number;
      payoutMinor: number;
      reservedByUserId: string;
      notes?: string;
    },
    db: Queryable
  ): Promise<MatchSettlement> => {
    const result = await db.query<MatchSettlement>(
      `INSERT INTO match_settlements (
         match_room_id,
         result_claim_id,
         winner_participant_id,
         winner_user_id,
         currency,
         gross_pool_minor,
         commission_bps,
         commission_minor,
         payout_minor,
         reserved_by_user_id,
         notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        input.matchRoomId,
        input.resultClaimId,
        input.winnerParticipantId,
        input.winnerUserId,
        input.currency,
        input.grossPoolMinor,
        input.commissionBps,
        input.commissionMinor,
        input.payoutMinor,
        input.reservedByUserId,
        input.notes ?? null
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Settlement creation failed.");
    return row;
  },

  createPayout: async (
    input: {
      settlementId: string;
      matchRoomId: string;
      participantId: string;
      userId: string;
      currency: string;
      amountMinor: number;
      queuedByUserId: string;
    },
    db: Queryable
  ): Promise<MatchPayout> => {
    const result = await db.query<MatchPayout>(
      `INSERT INTO match_payouts (
         settlement_id,
         match_room_id,
         participant_id,
         user_id,
         currency,
         amount_minor,
         queued_by_user_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        input.settlementId,
        input.matchRoomId,
        input.participantId,
        input.userId,
        input.currency,
        input.amountMinor,
        input.queuedByUserId
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Payout creation failed.");
    return row;
  },

  findPayoutForUpdate: async (payoutId: string, db: Queryable): Promise<MatchPayout | null> => {
    const result = await db.query<MatchPayout>("SELECT * FROM match_payouts WHERE id = $1 FOR UPDATE", [payoutId]);
    return result.rows[0] ?? null;
  },

  findSettlementForUpdate: async (settlementId: string, db: Queryable): Promise<MatchSettlement | null> => {
    const result = await db.query<MatchSettlement>(
      "SELECT * FROM match_settlements WHERE id = $1 FOR UPDATE",
      [settlementId]
    );
    return result.rows[0] ?? null;
  },

  findSettlementByRoom: async (matchRoomId: string, db: Queryable = dbPool): Promise<MatchSettlement | null> => {
    const result = await db.query<MatchSettlement>(
      "SELECT * FROM match_settlements WHERE match_room_id = $1",
      [matchRoomId]
    );
    return result.rows[0] ?? null;
  },

  updatePayoutStatus: async (
    payoutId: string,
    status: PayoutStatus,
    actorUserId: string,
    payoutReference: string | undefined,
    db: Queryable
  ): Promise<MatchPayout> => {
    const result = await db.query<MatchPayout>(
      `UPDATE match_payouts
       SET status = $2,
           completed_by_user_id = CASE WHEN $2 = 'completed' THEN $3 ELSE completed_by_user_id END,
           completed_at = CASE WHEN $2 = 'completed' THEN NOW() ELSE completed_at END,
           payout_reference = COALESCE($4, payout_reference),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [payoutId, status, actorUserId, payoutReference ?? null]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Payout status update failed.");
    return row;
  },

  updateSettlementStatus: async (
    settlementId: string,
    status: SettlementStatus,
    actorUserId: string,
    db: Queryable
  ): Promise<MatchSettlement> => {
    const result = await db.query<MatchSettlement>(
      `UPDATE match_settlements
       SET status = $2,
           completed_by_user_id = CASE WHEN $2 = 'completed' THEN $3 ELSE completed_by_user_id END,
           completed_at = CASE WHEN $2 = 'completed' THEN NOW() ELSE completed_at END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [settlementId, status, actorUserId]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Settlement status update failed.");
    return row;
  },

  createRefund: async (
    input: {
      matchRoomId: string;
      participantId: string;
      userId: string;
      currency: string;
      amountMinor: number;
      reason: string;
      queuedByUserId: string;
    },
    db: Queryable
  ): Promise<MatchRefund> => {
    const result = await db.query<MatchRefund>(
      `INSERT INTO match_refunds (
         match_room_id,
         participant_id,
         user_id,
         currency,
         amount_minor,
         reason,
         queued_by_user_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        input.matchRoomId,
        input.participantId,
        input.userId,
        input.currency,
        input.amountMinor,
        input.reason,
        input.queuedByUserId
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Refund creation failed.");
    return row;
  },

  findRefundForUpdate: async (refundId: string, db: Queryable): Promise<MatchRefund | null> => {
    const result = await db.query<MatchRefund>("SELECT * FROM match_refunds WHERE id = $1 FOR UPDATE", [refundId]);
    return result.rows[0] ?? null;
  },

  updateRefundStatus: async (
    refundId: string,
    status: RefundStatus,
    actorUserId: string,
    refundReference: string | undefined,
    db: Queryable
  ): Promise<MatchRefund> => {
    const result = await db.query<MatchRefund>(
      `UPDATE match_refunds
       SET status = $2,
           completed_by_user_id = CASE WHEN $2 = 'completed' THEN $3 ELSE completed_by_user_id END,
           completed_at = CASE WHEN $2 = 'completed' THEN NOW() ELSE completed_at END,
           refund_reference = COALESCE($4, refund_reference),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [refundId, status, actorUserId, refundReference ?? null]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Refund status update failed.");
    return row;
  },

  listPayouts: async (status?: PayoutStatus, db: Queryable = dbPool): Promise<MatchPayout[]> => {
    const result = await db.query<MatchPayout>(
      `SELECT * FROM match_payouts
       WHERE ($1::payout_status IS NULL OR status = $1)
       ORDER BY created_at DESC
       LIMIT 100`,
      [status ?? null]
    );
    return result.rows;
  },

  listRefunds: async (status?: RefundStatus, db: Queryable = dbPool): Promise<MatchRefund[]> => {
    const result = await db.query<MatchRefund>(
      `SELECT * FROM match_refunds
       WHERE ($1::refund_status IS NULL OR status = $1)
       ORDER BY created_at DESC
       LIMIT 100`,
      [status ?? null]
    );
    return result.rows;
  },

  listSettlements: async (status?: SettlementStatus, db: Queryable = dbPool): Promise<MatchSettlement[]> => {
    const result = await db.query<MatchSettlement>(
      `SELECT * FROM match_settlements
       WHERE ($1::settlement_status IS NULL OR status = $1)
       ORDER BY created_at DESC
       LIMIT 100`,
      [status ?? null]
    );
    return result.rows;
  }
};
