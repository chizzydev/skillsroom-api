import { dbPool } from "../config/db.js";
import { fundingQueries } from "../db/queries/fundingQueries.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { matchRoomQueries } from "../db/queries/matchRoomQueries.js";
import { resultQueries } from "../db/queries/resultQueries.js";
import { settlementQueries } from "../db/queries/settlementQueries.js";
import type { Queryable } from "../db/dbTypes.js";
import type { AuthenticatedUser } from "../types/auth.js";
import type { MatchParticipant, MatchRoom, MatchRoomStatus, PayoutStatus, RefundStatus, SettlementStatus } from "../types/domain.js";
import { AppError } from "../utils/AppError.js";
import { assertMatchTransition, listAllowedMatchTransitions } from "./matchStateMachine.js";
import { ledgerService } from "./ledgerService.js";
import { realtimeEventService } from "./realtimeEventService.js";
import { securityEventService } from "./securityEventService.js";

type ReserveSettlementInput = {
  matchRoomId: string;
  actor: AuthenticatedUser;
  notes?: string;
};

type CompletePayoutInput = {
  payoutId: string;
  actor: AuthenticatedUser;
  payoutReference: string;
};

type ReserveRefundsInput = {
  matchRoomId: string;
  actor: AuthenticatedUser;
  reason: string;
};

type CompleteRefundInput = {
  refundId: string;
  actor: AuthenticatedUser;
  refundReference: string;
};

async function transitionRoomIfAllowed(
  room: MatchRoom,
  nextStatus: MatchRoomStatus,
  actorUserId: string,
  reason: string,
  metadata: Record<string, unknown>,
  client: Queryable
) {
  if (room.status === nextStatus) return room;
  if (!listAllowedMatchTransitions(room.status).includes(nextStatus)) return room;
  assertMatchTransition(room.status, nextStatus);
  const updated = await matchRoomQueries.updateStatus(room.id, nextStatus, client);
  await matchRoomQueries.createStateEvent(
    {
      matchRoomId: room.id,
      fromStatus: room.status,
      toStatus: nextStatus,
      actorUserId,
      reason,
      metadata
    },
    client
  );
  return updated;
}

function approvedParticipants(participants: MatchParticipant[]) {
  return participants.filter((participant) => participant.participant_status === "joined" && participant.funding_status === "approved");
}

function calculateCommission(grossPoolMinor: number, commissionBps: number) {
  return Math.floor((grossPoolMinor * commissionBps) / 10_000);
}

export const settlementService = {
  reserveSettlement: async (input: ReserveSettlementInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await appUserQueries.upsert(
        {
          id: input.actor.id,
          email: input.actor.email,
          role: input.actor.role,
          status: input.actor.status
        },
        client
      );

      const room = await matchRoomQueries.findByIdForUpdate(input.matchRoomId, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
      if (room.status !== "settlement_pending") {
        throw new AppError("Room must be settlement pending before payout reservation.", 409, "ROOM_NOT_SETTLEMENT_PENDING");
      }

      const existing = await settlementQueries.findSettlementByRoom(room.id, client);
      if (existing) throw new AppError("Settlement has already been reserved for this room.", 409, "SETTLEMENT_ALREADY_RESERVED");

      const claims = await resultQueries.listClaimsForRoom(room.id, client);
      const approvedClaim = claims.find((claim) => claim.status === "admin_approved");
      if (!approvedClaim) {
        throw new AppError("An admin-approved result claim is required before settlement.", 409, "APPROVED_RESULT_REQUIRED");
      }

      const participants = await matchRoomQueries.listParticipants(room.id, client);
      const fundedParticipants = approvedParticipants(participants);
      if (fundedParticipants.length !== room.max_participants) {
        throw new AppError("All participants must have approved funding before settlement.", 409, "ROOM_NOT_FULLY_FUNDED");
      }

      const winner = fundedParticipants.find((participant) => participant.id === approvedClaim.claimed_winner_participant_id);
      if (!winner) throw new AppError("Approved winner is not a funded participant.", 409, "WINNER_NOT_FUNDED");

      const grossPoolMinor = room.entry_amount_minor * fundedParticipants.length;
      const commissionMinor = calculateCommission(grossPoolMinor, room.commission_bps);
      const payoutMinor = grossPoolMinor - commissionMinor;

      const settlement = await settlementQueries.createSettlement(
        {
          matchRoomId: room.id,
          resultClaimId: approvedClaim.id,
          winnerParticipantId: winner.id,
          winnerUserId: winner.user_id,
          currency: room.currency,
          grossPoolMinor,
          commissionBps: room.commission_bps,
          commissionMinor,
          payoutMinor,
          reservedByUserId: input.actor.id,
          notes: input.notes
        },
        client
      );

      const payout = await settlementQueries.createPayout(
        {
          settlementId: settlement.id,
          matchRoomId: room.id,
          participantId: winner.id,
          userId: winner.user_id,
          currency: room.currency,
          amountMinor: payoutMinor,
          queuedByUserId: input.actor.id
        },
        client
      );

      await ledgerService.appendBalancedTransaction(
        [
          {
            matchRoomId: room.id,
            participantId: null,
            userId: null,
            entryType: "settlement_reserved",
            direction: "debit",
            accountType: "match_escrow",
            currency: room.currency,
            amountMinor: grossPoolMinor,
            sourceType: "match_settlement",
            sourceId: settlement.id,
            createdByUserId: input.actor.id
          },
          {
            matchRoomId: room.id,
            participantId: winner.id,
            userId: winner.user_id,
            entryType: "settlement_reserved",
            direction: "credit",
            accountType: "player_receivable",
            currency: room.currency,
            amountMinor: payoutMinor,
            sourceType: "match_payout",
            sourceId: payout.id,
            createdByUserId: input.actor.id
          },
          {
            matchRoomId: room.id,
            participantId: null,
            userId: null,
            entryType: "commission_reserved",
            direction: "credit",
            accountType: "commission_revenue",
            currency: room.currency,
            amountMinor: commissionMinor,
            sourceType: "match_settlement",
            sourceId: settlement.id,
            createdByUserId: input.actor.id
          }
        ],
        client
      );
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: "match.settlement.reserved",
          entityType: "match_settlement",
          entityId: settlement.id,
          actorUserId: input.actor.id,
          payload: {
            payout_id: payout.id,
            payout_minor: payout.amount_minor,
            commission_minor: commissionMinor
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.settlements.changed",
          entityType: "match_payout",
          entityId: payout.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: { status: payout.status, amount_minor: payout.amount_minor }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: "settlement.reserved",
        actor: input.actor,
        message: "Settlement payout reserved.",
        metadata: { match_room_id: room.id, settlement_id: settlement.id, payout_id: payout.id }
      });

      return { settlement, payout };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  completePayout: async (input: CompletePayoutInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const payout = await settlementQueries.findPayoutForUpdate(input.payoutId, client);
      if (!payout) throw new AppError("Payout was not found.", 404, "PAYOUT_NOT_FOUND");
      if (payout.status !== "queued") throw new AppError("Only queued payouts can be completed.", 409, "PAYOUT_NOT_COMPLETABLE");

      const settlement = await settlementQueries.findSettlementForUpdate(payout.settlement_id, client);
      if (!settlement) throw new AppError("Settlement was not found.", 404, "SETTLEMENT_NOT_FOUND");
      const room = await matchRoomQueries.findByIdForUpdate(payout.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");

      const updatedPayout = await settlementQueries.updatePayoutStatus(
        payout.id,
        "completed",
        input.actor.id,
        input.payoutReference,
        client
      );
      const updatedSettlement = await settlementQueries.updateSettlementStatus(settlement.id, "completed", input.actor.id, client);

      await ledgerService.appendBalancedTransaction(
        [
          {
            matchRoomId: room.id,
            participantId: payout.participant_id,
            userId: payout.user_id,
            entryType: "manual_payout_completed",
            direction: "debit",
            accountType: "player_receivable",
            currency: payout.currency,
            amountMinor: payout.amount_minor,
            sourceType: "match_payout",
            sourceId: payout.id,
            createdByUserId: input.actor.id
          },
          {
            matchRoomId: room.id,
            participantId: payout.participant_id,
            userId: payout.user_id,
            entryType: "manual_payout_completed",
            direction: "credit",
            accountType: "platform_cash",
            currency: payout.currency,
            amountMinor: payout.amount_minor,
            sourceType: "match_payout",
            sourceId: payout.id,
            createdByUserId: input.actor.id
          }
        ],
        client
      );

      await transitionRoomIfAllowed(room, "completed", input.actor.id, "manual_payout_completed", {
        settlement_id: settlement.id,
        payout_id: payout.id
      }, client);
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: "match.payout.completed",
          entityType: "match_payout",
          entityId: updatedPayout.id,
          actorUserId: input.actor.id,
          payload: {
            status: updatedPayout.status,
            amount_minor: updatedPayout.amount_minor
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.settlements.changed",
          entityType: "match_payout",
          entityId: updatedPayout.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: { status: updatedPayout.status, amount_minor: updatedPayout.amount_minor }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: "payout.completed",
        actor: input.actor,
        message: "Manual payout completed.",
        metadata: { match_room_id: room.id, payout_id: payout.id }
      });

      return { settlement: updatedSettlement, payout: updatedPayout };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  reserveRefunds: async (input: ReserveRefundsInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const room = await matchRoomQueries.findByIdForUpdate(input.matchRoomId, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
      if (["completed", "refunded"].includes(room.status)) {
        throw new AppError("This room can no longer be queued for refunds.", 409, "ROOM_NOT_REFUNDABLE");
      }

      const participants = approvedParticipants(await matchRoomQueries.listParticipants(room.id, client));
      if (!participants.length) throw new AppError("No approved funding exists to refund.", 409, "NO_APPROVED_FUNDING");

      const refunds = [];
      for (const participant of participants) {
        const refund = await settlementQueries.createRefund(
          {
            matchRoomId: room.id,
            participantId: participant.id,
            userId: participant.user_id,
            currency: room.currency,
            amountMinor: room.entry_amount_minor,
            reason: input.reason,
            queuedByUserId: input.actor.id
          },
          client
        );
        refunds.push(refund);
      }

      await ledgerService.appendBalancedTransaction(
        [
          {
            matchRoomId: room.id,
            participantId: null,
            userId: null,
            entryType: "refund_reserved",
            direction: "debit",
            accountType: "match_escrow",
            currency: room.currency,
            amountMinor: room.entry_amount_minor * refunds.length,
            sourceType: "match_room",
            sourceId: room.id,
            createdByUserId: input.actor.id
          },
          ...refunds.map((refund) => ({
            matchRoomId: room.id,
            participantId: refund.participant_id,
            userId: refund.user_id,
            entryType: "refund_reserved" as const,
            direction: "credit" as const,
            accountType: "refund_liability" as const,
            currency: room.currency,
            amountMinor: refund.amount_minor,
            sourceType: "match_refund",
            sourceId: refund.id,
            createdByUserId: input.actor.id
          }))
        ],
        client
      );
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: "match.refunds.reserved",
          entityType: "match_room",
          entityId: room.id,
          actorUserId: input.actor.id,
          payload: {
            refund_count: refunds.length,
            refund_minor_total: room.entry_amount_minor * refunds.length
          }
        },
        client
      );
      for (const refund of refunds) {
        await realtimeEventService.emitForOperators(
          {
            eventType: "admin.queue.refunds.changed",
            entityType: "match_refund",
            entityId: refund.id,
            matchRoomId: room.id,
            actorUserId: input.actor.id,
            payload: { status: refund.status, amount_minor: refund.amount_minor }
          },
          client
        );
      }

      await client.query("COMMIT");
      await securityEventService.record({
        event: "refunds.reserved",
        actor: input.actor,
        message: "Refunds queued.",
        metadata: { match_room_id: room.id, refund_count: refunds.length }
      });

      return { refunds };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  completeRefund: async (input: CompleteRefundInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const refund = await settlementQueries.findRefundForUpdate(input.refundId, client);
      if (!refund) throw new AppError("Refund was not found.", 404, "REFUND_NOT_FOUND");
      if (refund.status !== "queued") throw new AppError("Only queued refunds can be completed.", 409, "REFUND_NOT_COMPLETABLE");
      const room = await matchRoomQueries.findByIdForUpdate(refund.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");

      const updatedRefund = await settlementQueries.updateRefundStatus(
        refund.id,
        "completed",
        input.actor.id,
        input.refundReference,
        client
      );
      await fundingQueries.updateParticipantFundingStatus(refund.participant_id, "refunded", client);

      await ledgerService.appendBalancedTransaction(
        [
          {
            matchRoomId: room.id,
            participantId: refund.participant_id,
            userId: refund.user_id,
            entryType: "manual_payout_completed",
            direction: "debit",
            accountType: "refund_liability",
            currency: refund.currency,
            amountMinor: refund.amount_minor,
            sourceType: "match_refund",
            sourceId: refund.id,
            createdByUserId: input.actor.id
          },
          {
            matchRoomId: room.id,
            participantId: refund.participant_id,
            userId: refund.user_id,
            entryType: "manual_payout_completed",
            direction: "credit",
            accountType: "platform_cash",
            currency: refund.currency,
            amountMinor: refund.amount_minor,
            sourceType: "match_refund",
            sourceId: refund.id,
            createdByUserId: input.actor.id
          }
        ],
        client
      );

      await transitionRoomIfAllowed(room, "refunded", input.actor.id, "manual_refund_completed", {
        refund_id: refund.id
      }, client);
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: "match.refund.completed",
          entityType: "match_refund",
          entityId: updatedRefund.id,
          actorUserId: input.actor.id,
          payload: {
            status: updatedRefund.status,
            amount_minor: updatedRefund.amount_minor
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.refunds.changed",
          entityType: "match_refund",
          entityId: updatedRefund.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: { status: updatedRefund.status, amount_minor: updatedRefund.amount_minor }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: "refund.completed",
        actor: input.actor,
        message: "Manual refund completed.",
        metadata: { match_room_id: room.id, refund_id: refund.id }
      });

      return updatedRefund;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  listSettlements: async (status?: SettlementStatus) => settlementQueries.listSettlements(status),
  listPayouts: async (status?: PayoutStatus) => settlementQueries.listPayouts(status),
  listRefunds: async (status?: RefundStatus) => settlementQueries.listRefunds(status)
};
