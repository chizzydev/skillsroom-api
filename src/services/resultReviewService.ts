import { dbPool } from "../config/db.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { communityQueries } from "../db/queries/communityQueries.js";
import { matchRoomQueries } from "../db/queries/matchRoomQueries.js";
import { resultQueries, type EvidenceInput } from "../db/queries/resultQueries.js";
import type { Queryable } from "../db/dbTypes.js";
import type {
  MatchParticipant,
  MatchRoom,
  MatchRoomStatus,
  ResultClaimStatus,
  ResultReviewDecision,
  UserNotification
} from "../types/domain.js";
import type { AuthenticatedUser } from "../types/auth.js";
import { AppError } from "../utils/AppError.js";
import { internalJobService } from "./internalJobService.js";
import { assertMatchTransition } from "./matchStateMachine.js";
import { realtimeEventService } from "./realtimeEventService.js";
import { securityEventService } from "./securityEventService.js";
import { settlementService } from "./settlementService.js";
import { tournamentService } from "./tournamentService.js";
import { scheduleNotificationEmails } from "./emailNotificationService.js";
import {
  assertClaimCanBeReviewed,
  RESULT_RESPONSE_REMINDER_LEAD_HOURS,
  RESULT_RESPONSE_WINDOW_HOURS
} from "./resultClaimPolicy.js";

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

function resultActionUrl(matchRoomId: string) {
  return `/matches/${encodeURIComponent(matchRoomId)}#result`;
}

function resultResponseActionUrl(matchRoomId: string) {
  return `/matches/${encodeURIComponent(matchRoomId)}#result-response`;
}

function responseDueLabel(value?: string | null) {
  if (!value) return `${RESULT_RESPONSE_WINDOW_HOURS} hours`;
  return new Date(value).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos"
  });
}

function opponentParticipants(participants: MatchParticipant[], claim: { claimant_participant_id: string; claimed_winner_participant_id: string }) {
  return participants.filter((participant) =>
    participant.participant_status === "joined" &&
    participant.id !== claim.claimant_participant_id &&
    participant.id !== claim.claimed_winner_participant_id
  );
}

async function createNotificationAndRealtime(
  input: {
    userId: string;
    actorUserId?: string | null;
    title: string;
    body: string;
    actionUrl: string;
    notificationType: string;
    matchRoomId: string;
    metadata?: Record<string, unknown>;
  },
  client: Queryable
) {
  const notification = await communityQueries.createNotification(
    {
      userId: input.userId,
      actorUserId: input.actorUserId ?? undefined,
      title: input.title,
      body: input.body,
      actionUrl: input.actionUrl,
      notificationType: input.notificationType,
      matchRoomId: input.matchRoomId,
      metadata: input.metadata
    },
    client
  );
  await realtimeEventService.emitNotificationCreated(notification, input.actorUserId ?? null, undefined, client);
  return notification;
}

async function notifyOpponentsOfResultClaim(
  room: MatchRoom,
  participants: MatchParticipant[],
  claim: { id: string; claimant_participant_id: string; claimed_winner_participant_id: string; opponent_response_due_at?: string | null },
  actorUserId: string,
  client: Queryable
) {
  const opponents = opponentParticipants(participants, claim);
  const notifications: UserNotification[] = [];
  for (const opponent of opponents) {
    const notification = await createNotificationAndRealtime(
      {
        userId: opponent.user_id,
        actorUserId,
        title: "Respond to match result",
        body: `A player submitted a result for ${room.title ?? room.room_code}. Agree if it is correct, or dispute it by ${responseDueLabel(claim.opponent_response_due_at)} if proof needs review.`,
        actionUrl: resultResponseActionUrl(room.id),
        notificationType: "match_result_response_required",
        matchRoomId: room.id,
        metadata: {
          result_claim_id: claim.id,
          opponent_response_due_at: claim.opponent_response_due_at ?? null
        }
      },
      client
    );
    notifications.push(notification);
  }
  return notifications;
}

async function enqueueResultResponseDeadlineCheck(claim: { id: string; opponent_response_due_at?: string | null }, client: Queryable) {
  if (!claim.opponent_response_due_at) return;
  await internalJobService.enqueue(
    {
      kind: "result_claim.response_due_check",
      payload: { resultClaimId: claim.id },
      priority: 60,
      idempotencyKey: `result-claim-response-due:${claim.id}`,
      runAfter: new Date(claim.opponent_response_due_at),
      maxAttempts: 8
    },
    client
  );
}

async function enqueueResultResponseReminder(claim: { id: string; opponent_response_due_at?: string | null }, client: Queryable) {
  if (!claim.opponent_response_due_at) return;
  const dueAt = new Date(claim.opponent_response_due_at).getTime();
  if (!Number.isFinite(dueAt)) return;
  const reminderAt = new Date(Math.max(Date.now(), dueAt - RESULT_RESPONSE_REMINDER_LEAD_HOURS * 60 * 60 * 1000));
  await internalJobService.enqueue(
    {
      kind: "result_claim.response_reminder",
      payload: { resultClaimId: claim.id },
      priority: 55,
      idempotencyKey: `result-claim-response-reminder:${claim.id}`,
      runAfter: reminderAt,
      maxAttempts: 6
    },
    client
  );
}

function reviewNotificationCopy(decision: ResultReviewDecision) {
  if (decision === "approve_claim") {
    return {
      title: "Result approved",
      body: "The match result was approved after the opponent agreed. Payout handling is now in progress."
    };
  }
  if (decision === "approve_no_response") {
    return {
      title: "Result awarded after no response",
      body: "The opponent response window expired, so Skillsroom awarded the result after checking the room proof."
    };
  }
  if (decision === "opponent_timeout_awarded") {
    return {
      title: "Result awarded after no response",
      body: "The opponent response window expired, so Skillsroom awarded the result after checking the room proof."
    };
  }
  if (decision === "mark_disputed") {
    return {
      title: "Result moved to dispute review",
      body: "The match result needs dispute review before payout can continue."
    };
  }
  if (decision === "void_match") {
    return {
      title: "Match voided, refunds queued",
      body: "No winner was confirmed, so entries are being returned after review."
    };
  }
  return {
    title: "Result claim rejected",
    body: "The submitted result claim was rejected after review. Check the room for the latest status."
  };
}

function savedReviewDecision(decision: ResultReviewDecision): ResultReviewDecision {
  return decision === "approve_no_response" ? "opponent_timeout_awarded" : decision;
}

function isTimeoutAwardDecision(decision: ResultReviewDecision) {
  return decision === "approve_no_response" || decision === "opponent_timeout_awarded";
}

function buildResultReviewMetadata(input: {
  decision: ResultReviewDecision;
  claim: {
    id: string;
    submitted_at: string;
    opponent_response_due_at: string | null;
    opponent_response_reminder_sent_at: string | null;
    opponent_response_overdue_at: string | null;
  };
  evidenceItems: Array<{
    id: string;
    evidence_type: string;
    title: string;
    uri: string | null;
    created_at: string;
  }>;
  responses?: Array<{
    id: string;
    responder_participant_id: string;
    responder_user_id: string;
    response: string;
    note: string | null;
    created_at: string;
  }>;
}) {
  const evidenceSnapshot = {
    captured_at: new Date().toISOString(),
    result_claim_id: input.claim.id,
    item_count: input.evidenceItems.length,
    items: input.evidenceItems.map((item) => ({
      id: item.id,
      type: item.evidence_type,
      title: item.title,
      has_file_or_link: Boolean(item.uri),
      created_at: item.created_at
    }))
  };

  if (input.decision === "void_match") {
    return {
      void_reason: "mutual_no_winner",
      refund_basis: "match_voided_no_winner",
      player_response_snapshot: {
        captured_at: new Date().toISOString(),
        item_count: input.responses?.length ?? 0,
        items: (input.responses ?? []).map((response) => ({
          id: response.id,
          responder_participant_id: response.responder_participant_id,
          responder_user_id: response.responder_user_id,
          response: response.response,
          note: response.note,
          created_at: response.created_at
        }))
      },
      evidence_snapshot: evidenceSnapshot
    };
  }

  if (!isTimeoutAwardDecision(input.decision)) return {};

  return {
    award_reason: "opponent_timeout_awarded",
    response_window_hours: RESULT_RESPONSE_WINDOW_HOURS,
    opponent_response_due_at: input.claim.opponent_response_due_at,
    opponent_response_reminder_sent_at: input.claim.opponent_response_reminder_sent_at,
    opponent_response_overdue_at: input.claim.opponent_response_overdue_at,
    result_submitted_at: input.claim.submitted_at,
    evidence_snapshot: evidenceSnapshot
  };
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
    const emailNotifications: UserNotification[] = [];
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
      await enqueueResultResponseDeadlineCheck(claim, client);
      await enqueueResultResponseReminder(claim, client);
      emailNotifications.push(...await notifyOpponentsOfResultClaim(room, participants, claim, input.actor.id, client));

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
      scheduleNotificationEmails(emailNotifications);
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
      await createNotificationAndRealtime(
        {
          userId: claim.claimant_user_id,
          actorUserId: input.actor.id,
          title: input.response === "agree" ? "Result accepted" : "Result disputed",
          body: input.response === "agree"
            ? "Your opponent accepted the result claim. It can now move to final review."
            : "Your opponent disputed the result claim. The room is now waiting for team review.",
          actionUrl: resultActionUrl(room.id),
          notificationType: input.response === "agree" ? "match_result_accepted" : "match_result_disputed",
          matchRoomId: room.id,
          metadata: {
            result_claim_id: claim.id,
            response_id: response.id,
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

  sendSubmittedClaimResponseReminder: async (claimId: string) => {
    const client = await dbPool.connect();
    const emailNotifications: UserNotification[] = [];
    try {
      await client.query("BEGIN");
      const claim = await resultQueries.findClaimForUpdate(claimId, client);
      if (!claim || claim.status !== "submitted" || claim.opponent_response_reminder_sent_at) {
        await client.query("COMMIT");
        return claim;
      }

      const dueAt = claim.opponent_response_due_at ? new Date(claim.opponent_response_due_at).getTime() : Number.NaN;
      if (!Number.isFinite(dueAt) || dueAt <= Date.now()) {
        await client.query("COMMIT");
        return claim;
      }

      const room = await matchRoomQueries.findByIdForUpdate(claim.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
      const participants = await matchRoomQueries.listParticipants(room.id, client);
      const updatedClaim = await resultQueries.markOpponentResponseReminderSent(claim.id, client);
      for (const opponent of opponentParticipants(participants, claim)) {
        const notification = await createNotificationAndRealtime(
          {
            userId: opponent.user_id,
            title: "Result response due soon",
            body: `A match result in ${room.title ?? room.room_code} still needs your response by ${responseDueLabel(claim.opponent_response_due_at)}. Agree if it is correct, or dispute it if proof needs review.`,
            actionUrl: resultResponseActionUrl(room.id),
            notificationType: "match_result_response_reminder",
            matchRoomId: room.id,
            metadata: {
              result_claim_id: claim.id,
              opponent_response_due_at: claim.opponent_response_due_at
            }
          },
          client
        );
        emailNotifications.push(notification);
      }

      await client.query("COMMIT");
      scheduleNotificationEmails(emailNotifications);
      return updatedClaim;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  markSubmittedClaimOverdue: async (claimId: string) => {
    const client = await dbPool.connect();
    const emailNotifications: UserNotification[] = [];
    try {
      await client.query("BEGIN");
      const claim = await resultQueries.findClaimForUpdate(claimId, client);
      if (!claim || claim.status !== "submitted") {
        await client.query("COMMIT");
        return null;
      }
      const dueAt = claim.opponent_response_due_at ? new Date(claim.opponent_response_due_at).getTime() : Number.NaN;
      if (!Number.isFinite(dueAt) || dueAt > Date.now() || claim.opponent_response_overdue_at) {
        await client.query("COMMIT");
        return claim;
      }

      const room = await matchRoomQueries.findByIdForUpdate(claim.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
      const updatedClaim = await resultQueries.markOpponentResponseOverdue(claim.id, client);
      const notification = await createNotificationAndRealtime(
        {
          userId: claim.claimant_user_id,
          title: "Opponent response overdue",
          body: "The opponent did not respond within the response window. Skillsroom can now review the result under the no-response policy.",
          actionUrl: resultResponseActionUrl(room.id),
          notificationType: "match_result_response_overdue",
          matchRoomId: room.id,
          metadata: {
            result_claim_id: claim.id,
            opponent_response_due_at: claim.opponent_response_due_at
          }
        },
        client
      );
      emailNotifications.push(notification);
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: "match.result.response_overdue",
          entityType: "result_claim",
          entityId: claim.id,
          payload: {
            status: updatedClaim.status,
            opponent_response_due_at: updatedClaim.opponent_response_due_at,
            opponent_response_overdue_at: updatedClaim.opponent_response_overdue_at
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
          payload: {
            status: updatedClaim.status,
            opponent_response_overdue_at: updatedClaim.opponent_response_overdue_at
          }
        },
        client
      );

      await client.query("COMMIT");
      scheduleNotificationEmails(emailNotifications);
      return updatedClaim;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  sweepOverdueSubmittedClaims: async (limit = 25) => {
    const dueClaims = await resultQueries.listDueSubmittedClaims(limit);
    let marked = 0;
    for (const claim of dueClaims) {
      const updatedClaim = await resultReviewService.markSubmittedClaimOverdue(claim.id);
      if (updatedClaim?.opponent_response_overdue_at) marked += 1;
    }
    return { checked: dueClaims.length, marked };
  },

  reviewClaim: async (input: ReviewClaimInput) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const claim = await resultQueries.findClaimForUpdate(input.claimId, client);
      if (!claim) throw new AppError("Result claim was not found.", 404, "RESULT_CLAIM_NOT_FOUND");
      if (!["submitted", "opponent_agreed", "opponent_disputed"].includes(claim.status)) {
        throw new AppError("This result claim has already been resolved.", 409, "RESULT_CLAIM_RESOLVED");
      }
      assertClaimCanBeReviewed(claim, input.decision);
      const decisionToRecord = savedReviewDecision(input.decision);

      const room = await matchRoomQueries.findByIdForUpdate(claim.match_room_id, client);
      if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
      let reviewClaimSnapshot = claim;
      if (isTimeoutAwardDecision(input.decision) && !claim.opponent_response_overdue_at) {
        reviewClaimSnapshot = await resultQueries.markOpponentResponseOverdue(claim.id, client);
      }
      const participants = await matchRoomQueries.listParticipants(room.id, client);
      const evidenceItems = (await resultQueries.listEvidenceForRoom(room.id, client)).filter((item) => item.result_claim_id === claim.id);
      const resultResponses = (await resultQueries.listResponsesForRoom(room.id, client)).filter((response) => response.result_claim_id === claim.id);

      const statusByDecision: Record<ResultReviewDecision, ResultClaimStatus> = {
        approve_claim: "admin_approved",
        approve_no_response: "admin_approved",
        opponent_timeout_awarded: "admin_approved",
        reject_claim: "admin_rejected",
        mark_disputed: "opponent_disputed",
        void_match: "admin_rejected"
      };
      const roomStatusByDecision: Record<ResultReviewDecision, MatchRoomStatus> = {
        approve_claim: "settlement_pending",
        approve_no_response: "settlement_pending",
        opponent_timeout_awarded: "settlement_pending",
        reject_claim: "under_review",
        mark_disputed: "disputed",
        void_match: "voided"
      };

      const review = await resultQueries.createReview(
        {
          resultClaimId: claim.id,
          decision: decisionToRecord,
          winnerParticipantId: ["approve_claim", "approve_no_response", "opponent_timeout_awarded"].includes(input.decision) ? claim.claimed_winner_participant_id : undefined,
          actorUserId: input.actor.id,
          note: input.note,
          metadata: buildResultReviewMetadata({
            decision: input.decision,
            claim: reviewClaimSnapshot,
            evidenceItems,
            responses: resultResponses
          })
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
      await transitionRoomIfNeeded(room, roomStatusByDecision[input.decision], input.actor.id, `result_review_${decisionToRecord}`, {
        result_claim_id: claim.id,
        review_id: review.id
      }, client);

      if (input.decision === "approve_claim" || isTimeoutAwardDecision(input.decision)) {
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
            actorUserId: input.actor.id,
            metadata: {
              settlement_basis: decisionToRecord,
              result_review_id: review.id,
              opponent_response_due_at: reviewClaimSnapshot.opponent_response_due_at,
              opponent_response_reminder_sent_at: reviewClaimSnapshot.opponent_response_reminder_sent_at,
              opponent_response_overdue_at: reviewClaimSnapshot.opponent_response_overdue_at
            }
          },
          client
        );
      }
      if (input.decision === "void_match") {
        await settlementService.autoReserveVoidRefunds(
          {
            matchRoomId: room.id,
            actorUserId: input.actor.id,
            reason: "Match closed without a winner after result review.",
            metadata: {
              refund_basis: "match_voided_no_winner",
              void_reason: "mutual_no_winner",
              result_claim_id: claim.id,
              result_review_id: review.id,
              player_response_count: resultResponses.length,
              evidence_item_count: evidenceItems.length
            }
          },
          client
        );
      }
      await realtimeEventService.emitMatchRoomEvent(
        room.id,
        {
          eventType: `match.result.reviewed.${decisionToRecord}`,
          entityType: "result_claim",
          entityId: updatedClaim.id,
          actorUserId: input.actor.id,
          payload: {
            decision: decisionToRecord,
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
            decision: decisionToRecord
          }
        },
        client
      );
      const reviewNotice = reviewNotificationCopy(decisionToRecord);
      for (const userId of [...new Set(participants.filter((participant) => participant.participant_status === "joined").map((participant) => participant.user_id))]) {
        await createNotificationAndRealtime(
          {
            userId,
            actorUserId: input.actor.id,
            title: reviewNotice.title,
            body: reviewNotice.body,
            actionUrl: resultActionUrl(room.id),
            notificationType: `match_result_review_${decisionToRecord}`,
            matchRoomId: room.id,
            metadata: {
              result_claim_id: claim.id,
              review_id: review.id,
              decision: decisionToRecord,
              award_reason: decisionToRecord === "opponent_timeout_awarded" ? "opponent_timeout_awarded" : undefined,
              refund_basis: decisionToRecord === "void_match" ? "match_voided_no_winner" : undefined
            }
          },
          client
        );
      }

      await client.query("COMMIT");
      await securityEventService.record({
        event: `result_claim.reviewed.${decisionToRecord}`,
        actor: input.actor,
        message: "Result claim reviewed.",
        metadata: { match_room_id: room.id, result_claim_id: claim.id, decision: decisionToRecord }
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
