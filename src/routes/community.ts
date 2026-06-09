import { Router } from "express";
import { communityController } from "../controllers/communityController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validateRequest.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  announcementParamsSchema,
  announcementQuerySchema,
  clanParamsSchema,
  clanQuerySchema,
  createAnnouncementSchema,
  createLivestreamSchema,
  createFeedItemSchema,
  createRoomInviteSchema,
  highlightsQuerySchema,
  inviteParamsSchema,
  inviteQuerySchema,
  leaderboardPlayerParamsSchema,
  leaderboardQuerySchema,
  livestreamParamsSchema,
  livestreamQuerySchema,
  matchWinnerParamsSchema,
  notificationParamsSchema,
  notificationQuerySchema,
  realtimeStreamQuerySchema,
  respondInviteSchema,
  tournamentWinnerParamsSchema,
  updateAnnouncementSchema,
  updateLivestreamSchema,
  upsertClanSchema,
  updateNotificationPreferencesSchema
} from "../validators/communityValidator.js";

export const communityRouter = Router();

communityRouter.get(
  "/realtime/stream",
  requireAuth,
  validateRequest({ query: realtimeStreamQuerySchema }),
  asyncHandler(communityController.realtimeStream)
);
communityRouter.get("/feed", requireAuth, asyncHandler(communityController.feed));
communityRouter.get("/referrals/me", requireAuth, asyncHandler(communityController.myReferrals));
communityRouter.get("/social-proof", asyncHandler(communityController.socialProof));
communityRouter.get(
  "/announcements",
  validateRequest({ query: announcementQuerySchema.omit({ status: true }) }),
  asyncHandler(communityController.announcements)
);
communityRouter.get(
  "/announcements/manage",
  requireAuth,
  validateRequest({ query: announcementQuerySchema }),
  asyncHandler(communityController.manageAnnouncements)
);
communityRouter.get(
  "/announcements/:announcementId",
  validateRequest({ params: announcementParamsSchema }),
  asyncHandler(communityController.announcementDetail)
);
communityRouter.get(
  "/livestreams",
  validateRequest({ query: livestreamQuerySchema }),
  asyncHandler(communityController.livestreams)
);
communityRouter.get(
  "/livestreams/view",
  requireAuth,
  validateRequest({ query: livestreamQuerySchema }),
  asyncHandler(communityController.accessibleLivestreams)
);
communityRouter.get(
  "/livestreams/manage",
  requireAuth,
  validateRequest({ query: livestreamQuerySchema }),
  asyncHandler(communityController.manageLivestreams)
);
communityRouter.post(
  "/livestreams",
  requireAuth,
  validateRequest({ body: createLivestreamSchema }),
  asyncHandler(communityController.createLivestream)
);
communityRouter.patch(
  "/livestreams/:livestreamId",
  requireAuth,
  validateRequest({ params: livestreamParamsSchema, body: updateLivestreamSchema }),
  asyncHandler(communityController.updateLivestream)
);
communityRouter.post(
  "/livestreams/:livestreamId/archive",
  requireAuth,
  validateRequest({ params: livestreamParamsSchema }),
  asyncHandler(communityController.archiveLivestream)
);
communityRouter.post(
  "/announcements",
  requireAuth,
  validateRequest({ body: createAnnouncementSchema }),
  asyncHandler(communityController.createAnnouncement)
);
communityRouter.patch(
  "/announcements/:announcementId",
  requireAuth,
  validateRequest({ params: announcementParamsSchema, body: updateAnnouncementSchema }),
  asyncHandler(communityController.updateAnnouncement)
);
communityRouter.post(
  "/announcements/:announcementId/publish",
  requireAuth,
  validateRequest({ params: announcementParamsSchema }),
  asyncHandler(communityController.publishAnnouncement)
);
communityRouter.post(
  "/announcements/:announcementId/archive",
  requireAuth,
  validateRequest({ params: announcementParamsSchema }),
  asyncHandler(communityController.archiveAnnouncement)
);
communityRouter.get(
  "/leaderboard",
  validateRequest({ query: leaderboardQuerySchema }),
  asyncHandler(communityController.leaderboard)
);
communityRouter.get(
  "/highlights",
  validateRequest({ query: highlightsQuerySchema }),
  asyncHandler(communityController.highlights)
);
communityRouter.get(
  "/clans",
  validateRequest({ query: clanQuerySchema }),
  asyncHandler(communityController.clans)
);
communityRouter.get("/clans/mine", requireAuth, asyncHandler(communityController.myClan));
communityRouter.put(
  "/clans/mine",
  requireAuth,
  validateRequest({ body: upsertClanSchema }),
  asyncHandler(communityController.upsertClan)
);
communityRouter.get(
  "/clans/:clanIdOrSlug",
  validateRequest({ params: clanParamsSchema }),
  asyncHandler(communityController.clanDetail)
);
communityRouter.get(
  "/winners/tournaments/:tournamentId",
  validateRequest({ params: tournamentWinnerParamsSchema }),
  asyncHandler(communityController.tournamentWinnerPage)
);
communityRouter.get(
  "/winners/matches/:matchRoomId",
  validateRequest({ params: matchWinnerParamsSchema }),
  asyncHandler(communityController.matchWinnerPage)
);
communityRouter.get(
  "/leaderboard/players/:userId",
  validateRequest({ params: leaderboardPlayerParamsSchema, query: leaderboardQuerySchema.omit({ limit: true }) }),
  asyncHandler(communityController.leaderboardPlayer)
);

communityRouter.get(
  "/notifications",
  requireAuth,
  validateRequest({ query: notificationQuerySchema }),
  asyncHandler(communityController.notifications)
);

communityRouter.post(
  "/notifications/read-all",
  requireAuth,
  asyncHandler(communityController.markAllNotificationsRead)
);

communityRouter.post(
  "/notifications/:id/read",
  requireAuth,
  validateRequest({ params: notificationParamsSchema }),
  asyncHandler(communityController.markNotificationRead)
);

communityRouter.get("/notification-preferences", requireAuth, asyncHandler(communityController.preferences));

communityRouter.put(
  "/notification-preferences",
  requireAuth,
  validateRequest({ body: updateNotificationPreferencesSchema }),
  asyncHandler(communityController.updatePreferences)
);

communityRouter.get(
  "/invites",
  requireAuth,
  validateRequest({ query: inviteQuerySchema }),
  asyncHandler(communityController.invites)
);

communityRouter.post(
  "/invites",
  requireAuth,
  validateRequest({ body: createRoomInviteSchema }),
  asyncHandler(communityController.createInvite)
);

communityRouter.post(
  "/invites/:id/respond",
  requireAuth,
  validateRequest({ params: inviteParamsSchema, body: respondInviteSchema }),
  asyncHandler(communityController.respondInvite)
);

communityRouter.post(
  "/feed",
  requireAuth,
  requireRole("support"),
  validateRequest({ body: createFeedItemSchema }),
  asyncHandler(communityController.createFeedItem)
);
