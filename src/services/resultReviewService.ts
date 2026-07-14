import { dbPool } from "../config/db.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { matchRoomQueries } from "../db/queries/matchRoomQueries.js";
import { resultQueries, type EvidenceInput } from "../db/queries/resultQueries.js";
import type { Queryable } from "../db/dbTypes.js";
import type {
  MatchParticipant,
  MatchRoom,
  MatchRoomStatus,
  ResultClaimStatus,
  ResultReviewDecision
} from "../types/domain.js";
import type { AuthenticatedUser } from "../types/auth.js";
import { AppError } from "../utils/AppError.js";
import { assertMatchTransition } from "./matchStateMachine.js";
import { realtimeEventService } from "./realtimeEventService.js";
import { securityEventService } from "./securityEventService.js";
import { settlementService } from "./settlementService.js";
import { tournamentService } from "./tournamentService.js";

const operatorRoles = new Set(["moderator", "admin", "owner"]);

type SubmitResultClaimInput = {
  matchRoomId: string;
  actor: AuthenticatedUser;
  claimedWinnerParticipantId: string;
  scoreSummary?: string;
  note?: string;
  evidence: EvidenceInput[];
};

type RespondToClaimInput = {
  claimId: string;
  actor: AuthenticatedUser;
  response: "agree" | "dispute";
  note?: string;
  evidence?: EvidenceInput[];
};

type ReviewClaimInput = {
  claimId: string;
  actor: AuthenticatedUser;
  decision: ResultReviewDecision;
  note?: string;
};

type NormalizedEvidenceInput = {
  evidenceType: EvidenceInput["evidenceType"];
  uri?: string;
  title: string;
  notes?: string;
};

function isOperator(actor: AuthenticatedUser) {
  return operatorRoles.has(actor.role);
}

function assertResultRoomStatus(status: MatchRoomStatus) {
  if (!["active", "awaiting_results", "under_review", "disputed"].includes(status)) {
    throw new AppError("This room is not ready for result evidence.", 409, "ROOM_NOT_READY_FOR_RESULTS");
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

function findParticipantOrThrow(participants: MatchParticipant[], participantId: string) {
  const participant = participants.find((item) => item.id === participantId);
  if (!participant || participant.participant_status !== "joined") {
    throw new AppError("Selected participant is not in this room.", 404, "PARTICIPANT_NOT_FOUND");
  }
  return participant;
}

function findActorParticipantOrThrow(participants: MatchParticipant[], actor: AuthenticatedUser) {
  const participant = participants.find((item) => item.user_id === actor.id && item.participant_status === "joined");
  if (!participant) {
    throw new AppError("Only joined room participants can perform this action.", 403, "ROOM_PARTICIPANT_REQUIRED");
  }
  return participant;
}

async function ensureParticipantUsersExist(
  participants: MatchParticipant[],
  actor: AuthenticatedUser,
  client: Queryable
) {
  const knownUserIds = new Set<string>();

  await appUserQueries.upsert(
    {
      id: actor.id,
      email: actor.email,
      role: actor.role,
      status: actor.status
    },
    client
  );
  knownUserIds.add(actor.id);

  for (const participant of participants) {
    if (participant.participant_status !== "joined" || knownUserIds.has(participant.user_id)) continue;
    await appUserQueries.upsert(
      {
        id: participant.user_id,
        role: "player",
        status: "active"
      },
      client
    );
    knownUserIds.add(participant.user_id);
  }
}

function normalizeEvidenceItems(evidence: EvidenceInput[], options?: { allowEmpty?: boolean }) {
  if (!evidence.length) {
    if (options?.allowEmpty) return [];
    throw new AppError("Upload at least one evidence file before submitting this result.", 400, "EVIDENCE_REQUIRED");
  }

  return evidence.map<NormalizedEvidenceInput>((item, index) => {
    const evidenceType = item.evidenceType;
    const uri = item.uri?.trim();
    const title = item.title?.trim();
    const notes = item.notes?.trim();

    if (!["screenshot", "video", "link", "note"].includes(evidenceType)) {
      throw new AppError("Choose a valid evidence type before submitting this result.", 400, "EVIDENCE_TYPE_INVALID", {
        evidence_index: index
      });
    }

    if (evidenceType !== "note" && !uri) {
      throw new AppError("Evidence file or link is required for screenshots, videos, and links.", 400, "EVIDENCE_URI_REQUIRED", {
        evidence_index: index,
        evidence_type: evidenceType
      });
    }

    return {
      evidenceType,
      uri: uri || undefined,
      title: title || `${evidenceType === "video" ? "Video" : evidenceType === "link" ? "Link" : "Screenshot"} evidence`,
      notes: notes || undefined
    };
  });
}

export const resultReviewService = {
  submitResultClaim: async (input: SubmitResultClaimInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");

      let room = await matchRoomQueries.findByIdForUpdate(input.matchRoomId, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
      assertResultRoomStatus(room.status);

      const participants = await matchRoomQueries.listParticipants(room.id, client);
      await ensureParticipantUsersExist(participants, input.actor, client);
      const claimant = findActorParticipantOrThrow(participants, input.actor);
      const winner = findParticipantOrThrow(participants, input.claimedWinnerParticipantId);
      if (winner.id !== claimant.id) {
        throw new AppError(
          "Submit your own result claim. The opponent can agree or dispute from their side.",
          403,
          "RESULT_CLAIM_WINNER_MUST_BE_SELF"
        );
      }
      const evidence = normalizeEvidenceItems(input.evidence);
      const existingOpenClaim = (await resultQueries.listClaimsForRoom(room.id, client)).find((claim) =>
        ["submitted", "opponent_agreed", "opponent_disputed"].includes(claim.status)
      );
      if (existingOpenClaim) {
        throw new AppError(
          "This room already has a result claim in progress. Review or resolve the current claim before submitting another one.",
          409,
          "RESULT_CLAIM_ALREADY_OPEN",
          { result_claim_id: existingOpenClaim.id }
        );
      }

      if (room.status === "active") {
        room = await transitionRoomIfNeeded(room, "awaiting_results", input.actor.id, "result_claim_started", {}, client);
      }

      const claim = await resultQueries.createClaim(
        {
          matchRoomId: room.id,
          claimantParticipantId: claimant.id,
          claimantUserId: input.actor.id,
          claimedWinnerParticipantId: winner.id,
          claimedWinnerUserId: winner.user_id,
          scoreSummary: input.scoreSummary,
          note: input.note
        },
        client
      );

      for (const item of evidence) {
        await resultQueries.createEvidenceItem(
          {
            matchRoomId: room.id,
            resultClaimId: claim.id,
            submittedByUserId: input.actor.id,
            participantId: claimant.id,
            evidenceType: item.evidenceType,
            uri: item.uri,
            title: item.title,
            notes: item.notes
          },
          client
        );
      }

      await transitionRoomIfNeeded(room, "under_review", input.actor.id, "result_claim_submitted", {
        result_claim_id: claim.id,
        claimed_winner_participant_id: winner.id
      }, client);
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: "match.result.submitted",
          entityType: "result_claim",
          entityId: claim.id,
          actorUserId: input.actor.id,
          payload: {
            status: claim.status,
            claimed_winner_participant_id: winner.id
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.results.changed",
          entityType: "result_claim",
          entityId: claim.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: {
            status: claim.status
          }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: "result_claim.submitted",
        actor: input.actor,
        message: "Result claim submitted.",
        metadata: { match_room_id: room.id, result_claim_id: claim.id }
      });

      return claim;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  respondToClaim: async (input: RespondToClaimInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const claim = await resultQueries.findClaimForUpdate(input.claimId, client);
      if (!claim) throw new AppError("Result claim was not found.", 404, "RESULT_CLAIM_NOT_FOUND");
      if (claim.status !== "submitted") {
        throw new AppError("This result claim is no longer accepting responses.", 409, "RESULT_CLAIM_NOT_RESPONDABLE");
      }

      const room = await matchRoomQueries.findByIdForUpdate(claim.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
      const participants = await matchRoomQueries.listParticipants(room.id, client);
      const responder = findActorParticipantOrThrow(participants, input.actor);
      if (responder.id === claim.claimant_participant_id || responder.id === claim.claimed_winner_participant_id) {
        throw new AppError(
          "Only the opponent can respond to this result claim.",
          409,
          "RESULT_CLAIM_OPPONENT_RESPONSE_REQUIRED"
        );
      }
      const existingResponse = await resultQueries.findResponseForParticipant(claim.id, responder.id, client);
      if (existingResponse) {
        throw new AppError("You have already responded to this result claim.", 409, "RESULT_CLAIM_ALREADY_RESPONDED");
      }

      const response = await resultQueries.createResponse(
        {
          resultClaimId: claim.id,
          responderParticipantId: responder.id,
          responderUserId: input.actor.id,
          response: input.response,
          note: input.note
        },
        client
      );

      const responseEvidence = normalizeEvidenceItems(input.evidence ?? [], { allowEmpty: true });
      for (const item of responseEvidence) {
        await resultQueries.createEvidenceItem(
          {
            matchRoomId: room.id,
            resultClaimId: claim.id,
            submittedByUserId: input.actor.id,
            participantId: responder.id,
            evidenceType: item.evidenceType,
            uri: item.uri,
            title: item.title,
            notes: item.notes
          },
          client
        );
      }

      const nextClaimStatus: ResultClaimStatus =
        input.response === "agree" ? "opponent_agreed" : "opponent_disputed";
      const nextRoomStatus: MatchRoomStatus = input.response === "agree" ? "under_review" : "disputed";
      await resultQueries.updateClaimStatus(claim.id, nextClaimStatus, client);
      await transitionRoomIfNeeded(room, nextRoomStatus, input.actor.id, `result_${input.response}`, {
        result_claim_id: claim.id,
        response_id: response.id
      }, client);
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: `match.result.${input.response}`,
          entityType: "result_claim",
          entityId: claim.id,
          actorUserId: input.actor.id,
          payload: {
            response_id: response.id,
            response: input.response,
            status: nextClaimStatus
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.results.changed",
          entityType: "result_claim",
          entityId: claim.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: {
            status: nextClaimStatus,
            response: input.response
          }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: `result_claim.${input.response}`,
        actor: input.actor,
        message: "Result claim response submitted.",
        metadata: { match_room_id: room.id, result_claim_id: claim.id }
      });

      return response;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  getRoomResults: async (matchRoomId: string, actor: AuthenticatedUser) => {
    const room = await matchRoomQueries.findById(matchRoomId);
    if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");

    const participant = await matchRoomQueries.findParticipant(matchRoomId, actor.id);
    if (!participant && !isOperator(actor)) {
      throw new AppError("Only room participants or operators can view result evidence.", 403, "RESULT_VIEW_FORBIDDEN");
    }

    const [participants, claims, evidence_items, responses, reviews] = await Promise.all([
      matchRoomQueries.listParticipants(matchRoomId),
      resultQueries.listClaimsForRoom(matchRoomId),
      resultQueries.listEvidenceForRoom(matchRoomId),
      resultQueries.listResponsesForRoom(matchRoomId),
      resultQueries.listReviewsForRoom(matchRoomId)
    ]);

    return { room, participants, claims, evidence_items, responses, reviews };
  },

  listResultQueue: async (status?: ResultClaimStatus) => resultQueries.listClaims(status),

  reviewClaim: async (input: ReviewClaimInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const claim = await resultQueries.findClaimForUpdate(input.claimId, client);
      if (!claim) throw new AppError("Result claim was not found.", 404, "RESULT_CLAIM_NOT_FOUND");
      if (!["submitted", "opponent_agreed", "opponent_disputed"].includes(claim.status)) {
        throw new AppError("This result claim has already been resolved.", 409, "RESULT_CLAIM_RESOLVED");
      }

      const room = await matchRoomQueries.findByIdForUpdate(claim.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");

      const statusByDecision: Record<ResultReviewDecision, ResultClaimStatus> = {
        approve_claim: "admin_approved",
        reject_claim: "admin_rejected",
        mark_disputed: "opponent_disputed",
        void_match: "admin_rejected"
      };
      const roomStatusByDecision: Record<ResultReviewDecision, MatchRoomStatus> = {
        approve_claim: "settlement_pending",
        reject_claim: "under_review",
        mark_disputed: "disputed",
        void_match: "voided"
      };

      const review = await resultQueries.createReview(
        {
          resultClaimId: claim.id,
          decision: input.decision,
          winnerParticipantId: input.decision === "approve_claim" ? claim.claimed_winner_participant_id : undefined,
          actorUserId: input.actor.id,
          note: input.note
        },
        client
      );

      const updatedClaim = await resultQueries.updateClaimStatus(
        claim.id,
        statusByDecision[input.decision],
        client,
        input.actor.id,
        input.note
      );
      await transitionRoomIfNeeded(room, roomStatusByDecision[input.decision], input.actor.id, `result_review_${input.decision}`, {
        result_claim_id: claim.id,
        review_id: review.id
      }, client);

      if (input.decision === "approve_claim") {
        const participants = await matchRoomQueries.listParticipants(room.id, client);
        await tournamentService.applyApprovedMatchResult(
          {
            matchRoomId: room.id,
            winnerParticipantId: claim.claimed_winner_participant_id,
            participants,
            actorUserId: input.actor.id,
            resultClaimId: claim.id,
            scoreSummary: claim.score_summary ?? undefined
          },
          client
        );
        await settlementService.autoReserveApprovedSettlement(
          {
            matchRoomId: room.id,
            resultClaimId: claim.id,
            actorUserId: input.actor.id
          },
          client
        );
      }
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: `match.result.reviewed.${input.decision}`,
          entityType: "result_claim",
          entityId: updatedClaim.id,
          actorUserId: input.actor.id,
          payload: {
            decision: input.decision,
            status: updatedClaim.status
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.results.changed",
          entityType: "result_claim",
          entityId: updatedClaim.id,
          matchRoomId: room.id,
          actorUserId: input.actor.id,
          payload: {
            status: updatedClaim.status,
            decision: input.decision
          }
        },
        client
      );

      await client.query("COMMIT");
      await securityEventService.record({
        event: `result_claim.reviewed.${input.decision}`,
        actor: input.actor,
        message: "Result claim reviewed.",
        metadata: { match_room_id: room.id, result_claim_id: claim.id }
      });

      return updatedClaim;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
};
