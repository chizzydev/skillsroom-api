import { randomUUID } from "node:crypto";
import { communityQueries } from "../db/queries/communityQueries.js";
import { internalJobQueries, type InternalJob } from "../db/queries/internalJobQueries.js";
import { matchRoomQueries } from "../db/queries/matchRoomQueries.js";
import { realtimeEventQueries, type RealtimeEventAudience } from "../db/queries/realtimeEventQueries.js";
import { tournamentQueries } from "../db/queries/tournamentQueries.js";
import type { Queryable } from "../db/dbTypes.js";
import type { ActivityFeedVisibility, JsonRecord } from "../types/domain.js";
import { logger } from "../utils/logger.js";
import { deliverNotificationEmailBatch, type EmailNotificationPayload } from "./emailNotificationService.js";
import { mobilePushNotificationService } from "./mobilePushNotificationService.js";

export type InternalJobKind =
  | "realtime.emit_for_users"
  | "realtime.emit_for_operators"
  | "realtime.emit_match_room"
  | "realtime.emit_tournament"
  | "mobile_push.process"
  | "notification.email_batch"
  | "community.feed_item.create"
  | "result_claim.response_reminder"
  | "result_claim.response_due_check";

type RealtimePayload = {
  eventType: string;
  entityType?: string | null;
  entityId?: string | null;
  matchRoomId?: string | null;
  tournamentId?: string | null;
  notificationId?: string | null;
  actorUserId?: string | null;
  payload?: JsonRecord;
};

type RealtimeUsersPayload = RealtimePayload & {
  userIds: string[];
};

const workerId = `${process.pid}:${randomUUID()}`;

function payloadObject(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function payloadString(payload: JsonRecord, key: string) {
  const value = payload[key];
  return typeof value === "string" && value.length ? value : null;
}

function payloadStringArray(payload: JsonRecord, key: string) {
  const value = payload[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}

function payloadEmailNotifications(payload: JsonRecord) {
  const value = payload.notifications;
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): EmailNotificationPayload[] => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const record = item as Record<string, unknown>;
    const userId = typeof record.user_id === "string" ? record.user_id : null;
    const title = typeof record.title === "string" ? record.title : null;
    const body = typeof record.body === "string" ? record.body : null;
    const notificationType = typeof record.notification_type === "string" ? record.notification_type : null;
    if (!userId || !title || !body || !notificationType) return [];
    return [{
      user_id: userId,
      title,
      body,
      action_url: typeof record.action_url === "string" ? record.action_url : null,
      notification_type: notificationType
    }];
  });
}

function uniqueUserIds(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0))];
}

function realtimeInput(payload: JsonRecord): RealtimePayload {
  const eventType = payloadString(payload, "eventType");
  if (!eventType) throw new Error("Realtime job payload is missing eventType.");
  return {
    eventType,
    entityType: payloadString(payload, "entityType"),
    entityId: payloadString(payload, "entityId"),
    matchRoomId: payloadString(payload, "matchRoomId"),
    tournamentId: payloadString(payload, "tournamentId"),
    notificationId: payloadString(payload, "notificationId"),
    actorUserId: payloadString(payload, "actorUserId"),
    payload: payloadObject(payload.payload)
  };
}

async function appendRealtimeForUsers(input: RealtimeUsersPayload, audience: RealtimeEventAudience = "user") {
  const recipients = uniqueUserIds(input.userIds);
  if (!recipients.length) return;
  await realtimeEventQueries.appendMany(
    recipients.map((userId) => ({
      audience,
      userId: audience === "user" ? userId : null,
      actorUserId: input.actorUserId ?? null,
      eventType: input.eventType,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      matchRoomId: input.matchRoomId ?? null,
      tournamentId: input.tournamentId ?? null,
      notificationId: input.notificationId ?? null,
      payload: input.payload ?? {}
    }))
  );
}

async function handleRealtimeForUsers(payload: JsonRecord) {
  await appendRealtimeForUsers({
    ...realtimeInput(payload),
    userIds: payloadStringArray(payload, "userIds")
  });
}

async function handleRealtimeForOperators(payload: JsonRecord) {
  const input = realtimeInput(payload);
  await realtimeEventQueries.appendMany([{
    audience: "operator",
    actorUserId: input.actorUserId ?? null,
    eventType: input.eventType,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    matchRoomId: input.matchRoomId ?? null,
    tournamentId: input.tournamentId ?? null,
    notificationId: input.notificationId ?? null,
    payload: input.payload ?? {}
  }]);
}

async function handleRealtimeMatchRoom(payload: JsonRecord) {
  const matchRoomId = payloadString(payload, "matchRoomId");
  if (!matchRoomId) throw new Error("Match room realtime job is missing matchRoomId.");
  const input = realtimeInput({ ...payload, matchRoomId });
  const [room, participants] = await Promise.all([
    matchRoomQueries.findById(matchRoomId),
    matchRoomQueries.listParticipants(matchRoomId)
  ]);
  const recipients = uniqueUserIds([
    room?.created_by_user_id,
    ...participants.filter((item) => item.participant_status === "joined").map((item) => item.user_id)
  ]);
  await appendRealtimeForUsers({ ...input, userIds: recipients, matchRoomId });
}

async function handleRealtimeTournament(payload: JsonRecord) {
  const tournamentId = payloadString(payload, "tournamentId");
  if (!tournamentId) throw new Error("Tournament realtime job is missing tournamentId.");
  const input = realtimeInput({ ...payload, tournamentId });
  const detail = await tournamentQueries.findDetailById(tournamentId);
  if (!detail) return;
  const recipients = uniqueUserIds([
    detail.created_by_user_id,
    ...detail.hosts.filter((host) => host.status === "active").map((host) => host.user_id),
    ...detail.entries.map((entry) => entry.captain_user_id),
    ...detail.entry_members.filter((member) => member.status === "active").map((member) => member.user_id)
  ]);
  await appendRealtimeForUsers({ ...input, userIds: recipients, tournamentId });
}

async function handleNotificationEmailBatch(payload: JsonRecord) {
  await deliverNotificationEmailBatch(payloadEmailNotifications(payload));
}

async function handleCommunityFeedItemCreate(payload: JsonRecord) {
  const eventType = payloadString(payload, "eventType");
  const title = payloadString(payload, "title");
  const body = payloadString(payload, "body");
  if (!eventType || !title || !body) throw new Error("Feed item job is missing eventType, title, or body.");
  const visibility = payloadString(payload, "visibility");
  await communityQueries.createFeedItem({
    actorUserId: payloadString(payload, "actorUserId") ?? undefined,
    subjectUserId: payloadString(payload, "subjectUserId") ?? undefined,
    matchRoomId: payloadString(payload, "matchRoomId") ?? undefined,
    eventType,
    visibility: visibility === "participants" || visibility === "admins" || visibility === "public"
      ? visibility as ActivityFeedVisibility
      : "public",
    title,
    body,
    metadata: payloadObject(payload.metadata)
  });
}

async function handleResultClaimResponseDueCheck(payload: JsonRecord) {
  const resultClaimId = payloadString(payload, "resultClaimId");
  if (!resultClaimId) throw new Error("Result claim response due job is missing resultClaimId.");
  const { resultReviewService } = await import("./resultReviewService.js");
  await resultReviewService.markSubmittedClaimOverdue(resultClaimId);
}

async function handleResultClaimResponseReminder(payload: JsonRecord) {
  const resultClaimId = payloadString(payload, "resultClaimId");
  if (!resultClaimId) throw new Error("Result claim response reminder job is missing resultClaimId.");
  const { resultReviewService } = await import("./resultReviewService.js");
  await resultReviewService.sendSubmittedClaimResponseReminder(resultClaimId);
}

async function handleJob(job: InternalJob) {
  switch (job.kind as InternalJobKind) {
    case "realtime.emit_for_users":
      await handleRealtimeForUsers(job.payload);
      if (payloadString(job.payload, "notificationId")) mobilePushNotificationService.kick();
      return;
    case "realtime.emit_for_operators":
      await handleRealtimeForOperators(job.payload);
      return;
    case "realtime.emit_match_room":
      await handleRealtimeMatchRoom(job.payload);
      return;
    case "realtime.emit_tournament":
      await handleRealtimeTournament(job.payload);
      return;
    case "mobile_push.process":
      await mobilePushNotificationService.processPending();
      return;
    case "notification.email_batch":
      await handleNotificationEmailBatch(job.payload);
      return;
    case "community.feed_item.create":
      await handleCommunityFeedItemCreate(job.payload);
      return;
    case "result_claim.response_reminder":
      await handleResultClaimResponseReminder(job.payload);
      return;
    case "result_claim.response_due_check":
      await handleResultClaimResponseDueCheck(job.payload);
      return;
    default:
      throw new Error(`Unsupported internal job kind: ${job.kind}`);
  }
}

function retryDelaySeconds(attempts: number) {
  return Math.min(300, Math.max(5, 2 ** Math.max(0, attempts - 1)));
}

export const internalJobService = {
  enqueue: internalJobQueries.enqueue,

  enqueueRealtime: (
    kind: Extract<InternalJobKind, "realtime.emit_for_users" | "realtime.emit_for_operators" | "realtime.emit_match_room" | "realtime.emit_tournament">,
    payload: JsonRecord,
    db?: Queryable
  ) => internalJobQueries.enqueue({ kind, payload, priority: kind === "realtime.emit_for_operators" ? 40 : 50 }, db),

  enqueueMobilePushProcess: (db?: Queryable) =>
    internalJobQueries.enqueue({
      kind: "mobile_push.process",
      payload: { reason: "notification_fanout" },
      priority: 70
    }, db),

  enqueueCommunityFeedItem: (
    input: {
      actorUserId?: string | null;
      subjectUserId?: string | null;
      matchRoomId?: string | null;
      eventType: string;
      visibility?: ActivityFeedVisibility;
      title: string;
      body: string;
      metadata?: JsonRecord;
    },
    db?: Queryable
  ) =>
    internalJobQueries.enqueue({
      kind: "community.feed_item.create",
      payload: {
        actorUserId: input.actorUserId ?? null,
        subjectUserId: input.subjectUserId ?? null,
        matchRoomId: input.matchRoomId ?? null,
        eventType: input.eventType,
        visibility: input.visibility ?? "public",
        title: input.title,
        body: input.body,
        metadata: input.metadata ?? {}
      },
      priority: 90
    }, db),

  processDue: async (limit = 25) => {
    await internalJobQueries.releaseStaleRunning(180);
    const jobs = await internalJobQueries.claimDue({ limit, workerId });
    let processed = 0;
    for (const job of jobs) {
      try {
        await handleJob(job);
        await internalJobQueries.markCompleted(job.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Internal job failed.";
        await internalJobQueries.markFailed({
          jobId: job.id,
          error: message,
          retryDelaySeconds: retryDelaySeconds(job.attempts)
        });
        logger.warn({ err: error, jobId: job.id, kind: job.kind }, "Internal background job failed.");
      } finally {
        processed += 1;
      }
    }
    const { resultReviewService } = await import("./resultReviewService.js");
    const overdueSweep = await resultReviewService.sweepOverdueSubmittedClaims(Math.max(5, Math.min(limit, 25)));
    return { processed, overdueClaimsMarked: overdueSweep.marked };
  }
};
