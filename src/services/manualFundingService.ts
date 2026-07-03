import { dbPool } from "../config/db.js";
import { fundingQueries } from "../db/queries/fundingQueries.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { matchRoomQueries } from "../db/queries/matchRoomQueries.js";
import { profileQueries } from "../db/queries/profileQueries.js";
import type { Queryable } from "../db/dbTypes.js";
import type {
  ManualFundingSubmission,
  ManualFundingSubmissionStatus,
  MatchRoom,
  MatchRoomStatus
} from "../types/domain.js";
import type { AuthenticatedUser } from "../types/auth.js";
import { AppError } from "../utils/AppError.js";
import { assertMatchTransition } from "./matchStateMachine.js";
import { realtimeEventService } from "./realtimeEventService.js";
import { ledgerService } from "./ledgerService.js";
import { securityEventService } from "./securityEventService.js";
import { assertManualCollectionAccount } from "./manualCollectionAccount.js";

const operatorRoles = new Set(["support", "moderator", "admin", "owner"]);

type SubmitFundingInput = {
  matchRoomId: string;
  actor: AuthenticatedUser;
  amountMinor: number;
  collectionBankName: string;
  collectionAccountNumber: string;
  collectionAccountName: string;
  transferReference?: string;
  senderAccountName: string;
  senderBankName: string;
  payoutRecipientName?: string;
  payoutBankName?: string;
  payoutAccountNumber?: string;
  payoutBankCode?: string;
  payoutNote?: string;
  proofUrl: string;
  proofNote?: string;
};

type ReviewFundingInput = {
  submissionId: string;
  actor: AuthenticatedUser;
  decision: "approve" | "reject";
  note?: string;
};

function isOperator(actor: AuthenticatedUser) {
  return operatorRoles.has(actor.role);
}

function maskAccountNumber(accountNumber: string) {
  const digits = accountNumber.replace(/\s+/g, "");
  if (digits.length <= 4) return digits;
  return `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

function maskSubmission(submission: ManualFundingSubmission, actor: AuthenticatedUser) {
  if (isOperator(actor) || submission.user_id === actor.id) return submission;

  if (submission.status === "approved") {
    return {
      ...submission,
      sender_account_name: null,
      payout_recipient_name: null,
      payout_bank_name: null,
      payout_account_number: null,
      payout_account_number_masked: null,
      payout_bank_code: null,
      payout_note: null,
      proof_note: null,
      review_note: null
    };
  }

  return {
    ...submission,
    transfer_reference: "hidden",
    sender_account_name: null,
    sender_bank_name: null,
    payout_recipient_name: null,
    payout_bank_name: null,
    payout_account_number: null,
    payout_account_number_masked: null,
    payout_bank_code: null,
    payout_note: null,
    proof_url: null,
    proof_note: null,
    review_note: null
  };
}

function assertFundingRoomStatus(status: MatchRoomStatus) {
  if (!["awaiting_funding", "funding_review"].includes(status)) {
    throw new AppError("This room is not accepting manual funding submissions.", 409, "ROOM_NOT_ACCEPTING_FUNDING");
  }
}

async function transitionRoomIfNeeded(
  room: MatchRoom,
  nextStatus: MatchRoomStatus,
  actorUserId: string,
  reason: string,
  metadata: Record<string, unknown>,
  client: Queryable
) {
  if (room.status === nextStatus) return room;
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

export const manualFundingService = {
  submitFunding: async (input: SubmitFundingInput) => {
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
      assertFundingRoomStatus(room.status);

      const participant = await matchRoomQueries.findParticipant(room.id, input.actor.id, client);
      if (!participant || participant.participant_status !== "joined") {
        throw new AppError("Only joined room participants can submit funding.", 403, "FUNDING_PARTICIPANT_REQUIRED");
      }

      if (participant.funding_status === "approved") {
        throw new AppError("This participant's funding is already approved.", 409, "FUNDING_ALREADY_APPROVED");
      }

      if (participant.funding_status === "submitted") {
        throw new AppError("Your funding proof is already under review.", 409, "FUNDING_ALREADY_SUBMITTED");
      }

      if (input.amountMinor !== room.entry_amount_minor) {
        throw new AppError("Funding amount must match the room entry amount exactly.", 409, "FUNDING_AMOUNT_MISMATCH", {
          expected_amount_minor: room.entry_amount_minor
        });
      }

      assertManualCollectionAccount({
        bankName: input.collectionBankName,
        accountNumber: input.collectionAccountNumber,
        accountName: input.collectionAccountName
      });

      if (input.payoutAccountNumber || input.payoutBankName || input.payoutRecipientName || input.payoutBankCode || input.payoutNote) {
        if (!input.payoutRecipientName || !input.payoutBankName || !input.payoutAccountNumber) {
          throw new AppError(
            "Recipient name, bank name, and account number are all required when adding payout instructions.",
            400,
            "PAYOUT_PROFILE_INCOMPLETE"
          );
        }

        await profileQueries.upsertPayoutProfile(
          {
            userId: input.actor.id,
            recipientName: input.payoutRecipientName,
            bankName: input.payoutBankName,
            accountNumber: input.payoutAccountNumber.replace(/\s+/g, ""),
            accountNumberMasked: maskAccountNumber(input.payoutAccountNumber),
            bankCode: input.payoutBankCode,
            payoutNote: input.payoutNote,
            currency: room.currency
          },
          client
        );
      }

      const submission = await fundingQueries.createSubmission(
        {
          matchRoomId: room.id,
          participantId: participant.id,
          userId: input.actor.id,
          currency: room.currency,
          amountMinor: input.amountMinor,
          transferReference: input.transferReference || `SCREENSHOT-${room.room_code}-${Date.now()}`,
          senderAccountName: input.senderAccountName,
          senderBankName: input.senderBankName,
          payoutRecipientName: input.payoutRecipientName,
          payoutBankName: input.payoutBankName,
          payoutAccountNumber: input.payoutAccountNumber?.replace(/\s+/g, ""),
          payoutAccountNumberMasked: input.payoutAccountNumber ? maskAccountNumber(input.payoutAccountNumber) : undefined,
          payoutBankCode: input.payoutBankCode,
          payoutNote: input.payoutNote,
          proofUrl: input.proofUrl,
          proofNote: input.proofNote
        },
        client
      );

      await fundingQueries.updateParticipantFundingStatus(participant.id, "submitted", client);
      await transitionRoomIfNeeded(room, "funding_review", input.actor.id, "funding_submitted", {
        submission_id: submission.id,
        participant_id: participant.id
      }, client);
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: "match.funding.submitted",
          entityType: "manual_funding_submission",
          entityId: submission.id,
          actorUserId: input.actor.id,
          payload: {
            participant_id: participant.id,
            amount_minor: submission.amount_minor,
            status: submission.status
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.funding.changed",
          entityType: "manual_funding_submission",
          entityId: submission.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: { status: submission.status, amount_minor: submission.amount_minor }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: "manual_funding.submitted",
        actor: input.actor,
        message: "Manual funding submitted.",
        metadata: { match_room_id: room.id, submission_id: submission.id }
      });

      return submission;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  getRoomFunding: async (matchRoomId: string, actor: AuthenticatedUser) => {
    const room = await matchRoomQueries.findById(matchRoomId);
    if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");

    const participant = await matchRoomQueries.findParticipant(matchRoomId, actor.id);
    if (!participant && !isOperator(actor)) {
      throw new AppError("Only room participants or operators can view funding.", 403, "FUNDING_VIEW_FORBIDDEN");
    }

    const participants = await matchRoomQueries.listParticipants(matchRoomId);
    const submissions = await fundingQueries.listSubmissionsForRoom(matchRoomId);
    const ledgerEntries = isOperator(actor) ? await fundingQueries.listLedgerEntriesForRoom(matchRoomId) : [];

    return {
      room,
      participants,
      submissions: submissions.map((submission) => maskSubmission(submission, actor)),
      ledger_entries: ledgerEntries
    };
  },

  listFundingQueue: async (status?: ManualFundingSubmissionStatus) => fundingQueries.listSubmissions(status),

  reviewFunding: async (input: ReviewFundingInput) => {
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

      const submission = await fundingQueries.findSubmissionForUpdate(input.submissionId, client);
      if (!submission) throw new AppError("Funding submission was not found.", 404, "FUNDING_SUBMISSION_NOT_FOUND");
      if (submission.status !== "submitted") {
        throw new AppError("Only submitted funding can be reviewed.", 409, "FUNDING_NOT_REVIEWABLE");
      }

      const room = await matchRoomQueries.findByIdForUpdate(submission.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");

      const nextStatus: ManualFundingSubmissionStatus = input.decision === "approve" ? "approved" : "rejected";
      const updatedSubmission = await fundingQueries.updateSubmissionStatus(
        submission.id,
        nextStatus,
        input.actor.id,
        input.note,
        client
      );

      await fundingQueries.createReview(
        {
          submissionId: submission.id,
          fromStatus: submission.status,
          toStatus: nextStatus,
          actorUserId: input.actor.id,
          note: input.note
        },
        client
      );

      await fundingQueries.updateParticipantFundingStatus(
        submission.participant_id,
        input.decision === "approve" ? "approved" : "rejected",
        client
      );

      if (input.decision === "approve") {
        await ledgerService.appendBalancedTransaction(
          [
            {
              matchRoomId: room.id,
              participantId: submission.participant_id,
              userId: submission.user_id,
              entryType: "manual_funding_approved",
              direction: "debit",
              accountType: "platform_cash",
              currency: submission.currency,
              amountMinor: submission.amount_minor,
              sourceType: "manual_funding_submission",
              sourceId: submission.id,
              createdByUserId: input.actor.id
            },
            {
              matchRoomId: room.id,
              participantId: submission.participant_id,
              userId: submission.user_id,
              entryType: "manual_funding_approved",
              direction: "credit",
              accountType: "match_escrow",
              currency: submission.currency,
              amountMinor: submission.amount_minor,
              sourceType: "manual_funding_submission",
              sourceId: submission.id,
              createdByUserId: input.actor.id
            }
          ],
          client
        );
      }

      const approvedCount = await fundingQueries.countParticipantsByFundingStatus(room.id, "approved", client);
      const submittedCount = await fundingQueries.countParticipantsByFundingStatus(room.id, "submitted", client);
      if (approvedCount >= room.max_participants) {
        await transitionRoomIfNeeded(room, "funded", input.actor.id, "funding_approved", {
          submission_id: submission.id
        }, client);
      } else if (input.decision === "reject" && submittedCount === 0 && room.status === "funding_review") {
        await transitionRoomIfNeeded(room, "awaiting_funding", input.actor.id, "funding_rejected", {
          submission_id: submission.id
        }, client);
      }
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: `match.funding.${nextStatus}`,
          entityType: "manual_funding_submission",
          entityId: updatedSubmission.id,
          actorUserId: input.actor.id,
          payload: {
            participant_id: updatedSubmission.participant_id,
            status: updatedSubmission.status,
            decision: input.decision
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.funding.changed",
          entityType: "manual_funding_submission",
          entityId: updatedSubmission.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: { status: updatedSubmission.status, decision: input.decision }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: `manual_funding.${nextStatus}`,
        actor: input.actor,
        message: "Manual funding reviewed.",
        metadata: { match_room_id: room.id, submission_id: submission.id, decision: input.decision }
      });

      return updatedSubmission;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
};
