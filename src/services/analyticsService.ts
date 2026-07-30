import { appUserQueries } from "../db/queries/appUserQueries.js";
import { analyticsQueries, type AnalyticsPlatform } from "../db/queries/analyticsQueries.js";
import type { AuthenticatedUser } from "../types/auth.js";
import { AppError } from "../utils/AppError.js";

type TrackInput = {
  actor: AuthenticatedUser;
  eventName: string;
  platform: AnalyticsPlatform;
  sessionId?: string;
  appVersion?: string;
  screen?: string;
  path?: string;
  entityType?: string;
  entityId?: string;
  matchRoomId?: string;
  tournamentId?: string;
  metadata?: Record<string, unknown>;
  occurredAt?: string;
};

const allowedMetadataKeys = new Set([
  "source",
  "action",
  "tab",
  "surface",
  "target",
  "queue",
  "mode",
  "entry_type",
  "status"
]);

function cleanMetadata(metadata: Record<string, unknown> | undefined) {
  if (!metadata) return {};
  return Object.fromEntries(
    Object.entries(metadata)
      .filter(([key, value]) => allowedMetadataKeys.has(key) && ["string", "number", "boolean"].includes(typeof value))
      .slice(0, 12)
  );
}

export const analyticsService = {
  track: async (input: TrackInput) => {
    if (input.eventName.startsWith("admin.")) {
      throw new AppError("Analytics event is not allowed.", 400, "ANALYTICS_EVENT_NOT_ALLOWED");
    }

    return analyticsQueries.trackEvent({
      eventName: input.eventName,
      platform: input.platform,
      userId: input.actor.id,
      sessionId: input.sessionId,
      appVersion: input.appVersion,
      screen: input.screen,
      path: input.path,
      entityType: input.entityType,
      entityId: input.entityId,
      matchRoomId: input.matchRoomId,
      tournamentId: input.tournamentId,
      metadata: cleanMetadata(input.metadata),
      occurredAt: input.occurredAt
    });
  },

  adminSummary: (days: number) => analyticsQueries.summary({ days }),

  updateReportingSettings: (input: {
    actor: AuthenticatedUser;
    productionActivityStartsAt: string;
    productionRevenueStartsAt: string;
    note: string;
  }) =>
    analyticsQueries.updateSettings({
      productionActivityStartsAt: input.productionActivityStartsAt,
      productionRevenueStartsAt: input.productionRevenueStartsAt,
      note: input.note,
      actorUserId: input.actor.id
    }),

  excludeUser: async (input: { actor: AuthenticatedUser; userId: string; reason: string }) => {
    const user = await appUserQueries.findById(input.userId);
    if (!user) {
      throw new AppError("No player or team member was found for that user ID.", 404, "ANALYTICS_USER_NOT_FOUND");
    }

    return analyticsQueries.excludeUser({
      userId: input.userId,
      reason: input.reason,
      actorUserId: input.actor.id
    });
  },

  removeExcludedUser: async (input: { userId: string }) => {
    const removed = await analyticsQueries.removeExcludedUser(input.userId);
    if (!removed) {
      throw new AppError("This player is not currently excluded from analytics.", 404, "ANALYTICS_EXCLUSION_NOT_FOUND");
    }
    return removed;
  }
};
