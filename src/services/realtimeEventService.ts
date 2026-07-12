import type { AuthenticatedUser } from "../types/auth.js";
import { matchRoomQueries } from "../db/queries/matchRoomQueries.js";
import { realtimeEventQueries, type RealtimeEventAudience } from "../db/queries/realtimeEventQueries.js";
import { tournamentQueries } from "../db/queries/tournamentQueries.js";
import type { Queryable } from "../db/dbTypes.js";
import { mobilePushNotificationService } from "./mobilePushNotificationService.js";

type EmitRealtimeEventInput = {
  eventType: string;
  entityType?: string | null;
  entityId?: string | null;
  matchRoomId?: string | null;
  tournamentId?: string | null;
  notificationId?: string | null;
  actorUserId?: string | null;
  payload?: Record<string, unknown>;
};

type EmitUserRealtimeEventInput = EmitRealtimeEventInput & {
  userIds: string[];
};

function uniqueUserIds(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0))];
}

export const realtimeEventService = {
  listVisibleSince: (actor: AuthenticatedUser, afterId?: string | null, limit?: number) =>
    realtimeEventQueries.listVisibleSince(actor, afterId, limit),
  latestVisibleId: (actor: AuthenticatedUser) => realtimeEventQueries.latestVisibleId(actor),

  emitForUsers: async (input: EmitUserRealtimeEventInput, db?: Queryable) => {
    const recipients = uniqueUserIds(input.userIds);
    if (!recipients.length) return [];

    return realtimeEventQueries.appendMany(
      recipients.map((userId) => ({
        audience: "user" as RealtimeEventAudience,
        userId,
        actorUserId: input.actorUserId ?? null,
        eventType: input.eventType,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        matchRoomId: input.matchRoomId ?? null,
        tournamentId: input.tournamentId ?? null,
        notificationId: input.notificationId ?? null,
        payload: input.payload ?? {}
      })),
      db
    );
  },

  emitForOperators: async (input: EmitRealtimeEventInput, db?: Queryable) =>
    realtimeEventQueries.appendMany(
      [{
        audience: "operator",
        actorUserId: input.actorUserId ?? null,
        eventType: input.eventType,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        matchRoomId: input.matchRoomId ?? null,
        tournamentId: input.tournamentId ?? null,
        notificationId: input.notificationId ?? null,
        payload: input.payload ?? {}
      }],
      db
    ),

  emitNotificationCreated: async (
    notification: { id: string; user_id: string; notification_type: string; match_room_id: string | null; title: string; action_url: string | null; created_at: string },
    actorUserId?: string | null,
    tournamentId?: string | null,
    db?: Queryable
  ) => {
    const emitted = await realtimeEventService.emitForUsers(
      {
        userIds: [notification.user_id],
        eventType: "notification.created",
        entityType: "notification",
        entityId: notification.id,
        matchRoomId: notification.match_room_id,
        tournamentId,
        notificationId: notification.id,
        actorUserId,
        payload: {
          notification_type: notification.notification_type,
          title: notification.title,
          action_url: notification.action_url,
          created_at: notification.created_at
        }
      },
      db
    );
    mobilePushNotificationService.kick();
    return emitted;
  },

  emitNotificationRead: async (
    notification: { id: string; user_id: string; notification_type: string; match_room_id: string | null; read_at?: string | null },
    actorUserId?: string | null,
    db?: Queryable
  ) =>
    realtimeEventService.emitForUsers(
      {
        userIds: [notification.user_id],
        eventType: "notification.read",
        entityType: "notification",
        entityId: notification.id,
        matchRoomId: notification.match_room_id,
        notificationId: notification.id,
        actorUserId,
        payload: {
          notification_type: notification.notification_type,
          read_at: notification.read_at ?? null
        }
      },
      db
    ),

  emitMatchRoomEvent: async (matchRoomId: string, input: EmitRealtimeEventInput, db?: Queryable) => {
    const [room, participants] = await Promise.all([
      matchRoomQueries.findById(matchRoomId, db),
      matchRoomQueries.listParticipants(matchRoomId, db)
    ]);

    const recipients = uniqueUserIds([
      room?.created_by_user_id,
      ...participants.filter((item) => item.participant_status === "joined").map((item) => item.user_id)
    ]);

    return realtimeEventService.emitForUsers(
      {
        ...input,
        userIds: recipients,
        matchRoomId
      },
      db
    );
  },

  emitTournamentEvent: async (tournamentId: string, input: EmitRealtimeEventInput, db?: Queryable) => {
    const detail = await tournamentQueries.findDetailById(tournamentId, db);
    if (!detail) return [];

    const recipients = uniqueUserIds([
      detail.created_by_user_id,
      ...detail.hosts.filter((host) => host.status === "active").map((host) => host.user_id),
      ...detail.entries.map((entry) => entry.captain_user_id),
      ...detail.entry_members.filter((member) => member.status === "active").map((member) => member.user_id)
    ]);

    return realtimeEventService.emitForUsers(
      {
        ...input,
        userIds: recipients,
        tournamentId
      },
      db
    );
  }
};
