import type { Request, Response } from "express";
import { communityService } from "../services/communityService.js";
import { realtimeEventService } from "../services/realtimeEventService.js";
import type { NotificationStatus, RoomInviteStatus } from "../types/domain.js";
import { AppError } from "../utils/AppError.js";
import { ok } from "../utils/apiResponse.js";

function requireUser(req: Request) {
  if (!req.authUser) throw new AppError("Authentication is required.", 401, "AUTH_REQUIRED");
  return req.authUser;
}

function requiredParam(value: unknown, name: string) {
  if (typeof value !== "string") throw new AppError(`Route parameter ${name} is required.`, 400, "ROUTE_PARAM_REQUIRED");
  return value;
}

export const communityController = {
  realtimeStream: async (req: Request, res: Response) => {
    const actor = requireUser(req);
    const requestedCursor = typeof req.query.cursor === "string" ? req.query.cursor : null;
    const lastEventId = typeof req.headers["last-event-id"] === "string" ? req.headers["last-event-id"] : null;
    let cursor = requestedCursor ?? lastEventId ?? null;
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    let closed = false;

    req.on("close", () => {
      closed = true;
    });

    req.on("aborted", () => {
      closed = true;
    });

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    if (!cursor) {
      cursor = await realtimeEventService.latestVisibleId(actor);
    }

    const writeEvent = (event: string, payload: unknown, id?: string) => {
      if (id) res.write(`id: ${id}\n`);
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    writeEvent("ready", { cursor, connected_at: new Date().toISOString() });

    while (!closed) {
      const events = await realtimeEventService.listVisibleSince(actor, cursor, limit);
      if (events.length) {
        for (const event of events) {
          writeEvent("realtime-event", event, event.id);
          cursor = event.id;
        }
      } else {
        writeEvent("heartbeat", { cursor, at: new Date().toISOString() });
      }

      if (closed) break;
      await new Promise((resolve) => setTimeout(resolve, events.length ? 250 : 1500));
    }

    res.end();
  },

  socialProof: async (_req: Request, res: Response) => {
    res.json(ok(await communityService.socialProof()));
  },

  livestreams: async (req: Request, res: Response) => {
    res.json(ok(await communityService.livestreams({
      targetType: req.query.target_type as "tournament" | "match_room",
      tournamentId: req.query.tournament_id as string | undefined,
      matchRoomId: req.query.match_room_id as string | undefined
    })));
  },

  accessibleLivestreams: async (req: Request, res: Response) => {
    res.json(ok(await communityService.accessibleLivestreams(requireUser(req), {
      targetType: req.query.target_type as "tournament" | "match_room",
      tournamentId: req.query.tournament_id as string | undefined,
      matchRoomId: req.query.match_room_id as string | undefined
    })));
  },

  manageLivestreams: async (req: Request, res: Response) => {
    res.json(ok(await communityService.manageLivestreams(requireUser(req), {
      targetType: req.query.target_type as "tournament" | "match_room",
      tournamentId: req.query.tournament_id as string | undefined,
      matchRoomId: req.query.match_room_id as string | undefined
    })));
  },

  createLivestream: async (req: Request, res: Response) => {
    const livestream = await communityService.createLivestream({
      actor: requireUser(req),
      targetType: req.body.target_type,
      tournamentId: req.body.tournament_id,
      matchRoomId: req.body.match_room_id,
      provider: req.body.provider,
      visibility: req.body.visibility,
      title: req.body.title,
      streamUrl: req.body.stream_url,
      displayOrder: req.body.display_order,
      isFeatured: req.body.is_featured
    });
    res.status(201).json(ok({ livestream }));
  },

  updateLivestream: async (req: Request, res: Response) => {
    const livestream = await communityService.updateLivestream(requireUser(req), requiredParam(req.params.livestreamId, "livestreamId"), {
      provider: req.body.provider,
      visibility: req.body.visibility,
      title: req.body.title,
      streamUrl: req.body.stream_url,
      displayOrder: req.body.display_order,
      isFeatured: req.body.is_featured
    });
    res.json(ok({ livestream }));
  },

  archiveLivestream: async (req: Request, res: Response) => {
    const livestream = await communityService.archiveLivestream(requireUser(req), requiredParam(req.params.livestreamId, "livestreamId"));
    res.json(ok({ livestream }));
  },

  announcements: async (req: Request, res: Response) => {
    res.json(ok(await communityService.announcements({
      scope: req.query.scope as "platform" | "tournament" | undefined,
      tournamentId: req.query.tournament_id as string | undefined,
      category: req.query.category as
        | "announcement"
        | "tournament_update"
        | "winner_post"
        | "maintenance"
        | "incident"
        | "sponsor_note"
        | undefined,
      priority: req.query.priority as "low" | "normal" | "high" | "critical" | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined
    })));
  },

  manageAnnouncements: async (req: Request, res: Response) => {
    res.json(ok(await communityService.manageAnnouncements(requireUser(req), {
      scope: req.query.scope as "platform" | "tournament" | undefined,
      tournamentId: req.query.tournament_id as string | undefined,
      category: req.query.category as
        | "announcement"
        | "tournament_update"
        | "winner_post"
        | "maintenance"
        | "incident"
        | "sponsor_note"
        | undefined,
      priority: req.query.priority as "low" | "normal" | "high" | "critical" | undefined,
      status: req.query.status as "draft" | "published" | "archived" | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined
    })));
  },

  announcementDetail: async (req: Request, res: Response) => {
    res.json(ok(await communityService.announcementDetail(requiredParam(req.params.announcementId, "announcementId"))));
  },

  createAnnouncement: async (req: Request, res: Response) => {
    const announcement = await communityService.createAnnouncement({
      actor: requireUser(req),
      scope: req.body.scope,
      tournamentId: req.body.tournament_id,
      gameId: req.body.game_id,
      category: req.body.category,
      priority: req.body.priority,
      title: req.body.title,
      summary: req.body.summary,
      body: req.body.body,
      ctaLabel: req.body.cta_label,
      ctaUrl: req.body.cta_url,
      publishNow: req.body.publish_now
    });
    res.status(201).json(ok({ announcement }));
  },

  updateAnnouncement: async (req: Request, res: Response) => {
    const announcement = await communityService.updateAnnouncement(requireUser(req), requiredParam(req.params.announcementId, "announcementId"), {
      gameId: req.body.game_id,
      category: req.body.category,
      priority: req.body.priority,
      title: req.body.title,
      summary: req.body.summary,
      body: req.body.body,
      ctaLabel: req.body.cta_label,
      ctaUrl: req.body.cta_url
    });
    res.json(ok({ announcement }));
  },

  publishAnnouncement: async (req: Request, res: Response) => {
    const announcement = await communityService.publishAnnouncement(requireUser(req), requiredParam(req.params.announcementId, "announcementId"));
    res.json(ok({ announcement }));
  },

  archiveAnnouncement: async (req: Request, res: Response) => {
    const announcement = await communityService.archiveAnnouncement(requireUser(req), requiredParam(req.params.announcementId, "announcementId"));
    res.json(ok({ announcement }));
  },

  notifications: async (req: Request, res: Response) => {
    const notifications = await communityService.listNotifications(
      requireUser(req),
      req.query.status as NotificationStatus | undefined
    );
    res.json(ok({ notifications }));
  },

  markNotificationRead: async (req: Request, res: Response) => {
    const notification = await communityService.markNotificationRead(requireUser(req), requiredParam(req.params.id, "id"));
    res.json(ok({ notification }));
  },

  markAllNotificationsRead: async (req: Request, res: Response) => {
    res.json(ok(await communityService.markAllNotificationsRead(requireUser(req))));
  },

  preferences: async (req: Request, res: Response) => {
    const preferences = await communityService.getPreferences(requireUser(req));
    res.json(ok({ preferences }));
  },

  updatePreferences: async (req: Request, res: Response) => {
    const preferences = await communityService.updatePreferences(requireUser(req), {
      inAppEnabled: req.body.in_app_enabled,
      emailEnabled: req.body.email_enabled,
      smsEnabled: req.body.sms_enabled,
      roomInvitesEnabled: req.body.room_invites_enabled,
      matchUpdatesEnabled: req.body.match_updates_enabled,
      marketingEnabled: req.body.marketing_enabled
    });
    res.json(ok({ preferences }));
  },

  createInvite: async (req: Request, res: Response) => {
    const invite = await communityService.createInvite({
      actor: requireUser(req),
      matchRoomId: req.body.match_room_id,
      matchRoomCode: req.body.match_room_code,
      inviteeUserId: req.body.invitee_user_id,
      inviteeUsername: req.body.invitee_username,
      message: req.body.message
    });
    res.status(201).json(ok({ invite }));
  },

  invites: async (req: Request, res: Response) => {
    const invites = await communityService.listInvites(
      requireUser(req),
      req.query.status as RoomInviteStatus | undefined
    );
    res.json(ok({ invites }));
  },

  respondInvite: async (req: Request, res: Response) => {
    const invite = await communityService.respondInvite({
      actor: requireUser(req),
      inviteId: requiredParam(req.params.id, "id"),
      response: req.body.response
    });
    res.json(ok({ invite }));
  },

  feed: async (_req: Request, res: Response) => {
    const feed = await communityService.feed();
    res.json(ok({ feed }));
  },

  myReferrals: async (req: Request, res: Response) => {
    res.json(ok(await communityService.myReferrals(requireUser(req))));
  },

  leaderboard: async (req: Request, res: Response) => {
    res.json(ok(await communityService.leaderboard({
      gameSlug: req.query.game_slug as string | undefined,
      city: req.query.city as string | undefined,
      campus: req.query.campus as string | undefined,
      region: req.query.region as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined
    })));
  },

  leaderboardPlayer: async (req: Request, res: Response) => {
    const userId = requiredParam(req.params.userId, "userId");
    const ranking = await communityService.leaderboardPlayer(userId, {
      gameSlug: req.query.game_slug as string | undefined,
      city: req.query.city as string | undefined,
      campus: req.query.campus as string | undefined,
      region: req.query.region as string | undefined
    });
    if (!ranking.player) throw new AppError("Public leaderboard player was not found.", 404, "PUBLIC_PLAYER_NOT_FOUND");
    res.json(ok(ranking));
  },

  highlights: async (req: Request, res: Response) => {
    res.json(ok(await communityService.highlights(req.query.limit ? Number(req.query.limit) : undefined)));
  },

  clans: async (req: Request, res: Response) => {
    res.json(ok(await communityService.clans({
      gameSlug: req.query.game_slug as string | undefined,
      city: req.query.city as string | undefined,
      campus: req.query.campus as string | undefined,
      region: req.query.region as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined
    })));
  },

  myClan: async (req: Request, res: Response) => {
    res.json(ok(await communityService.myClan(requireUser(req))));
  },

  upsertClan: async (req: Request, res: Response) => {
    const clan = await communityService.upsertClan({
      actor: requireUser(req),
      name: req.body.name,
      tag: req.body.tag,
      description: req.body.description,
      region: req.body.region,
      city: req.body.city,
      campus: req.body.campus,
      avatarUrl: req.body.avatar_url,
      bannerUrl: req.body.banner_url,
      visibility: req.body.visibility,
      gameFocus: req.body.game_focus
    });
    res.json(ok({ clan }));
  },

  clanDetail: async (req: Request, res: Response) => {
    res.json(ok(await communityService.clanDetail(requiredParam(req.params.clanIdOrSlug, "clanIdOrSlug"))));
  },

  tournamentWinnerPage: async (req: Request, res: Response) => {
    const winnerPage = await communityService.tournamentWinnerPage(requiredParam(req.params.tournamentId, "tournamentId"));
    res.json(ok(winnerPage));
  },

  matchWinnerPage: async (req: Request, res: Response) => {
    const winnerPage = await communityService.matchWinnerPage(requiredParam(req.params.matchRoomId, "matchRoomId"));
    res.json(ok(winnerPage));
  },

  createFeedItem: async (req: Request, res: Response) => {
    const item = await communityService.createFeedItem(requireUser(req), {
      title: req.body.title,
      body: req.body.body,
      eventType: req.body.event_type,
      matchRoomId: req.body.match_room_id
    });
    res.status(201).json(ok({ item }));
  }
};
