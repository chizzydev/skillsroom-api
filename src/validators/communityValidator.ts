import { z } from "zod";

export const notificationQuerySchema = z.object({
  status: z.enum(["unread", "read", "archived"]).optional()
});

export const realtimeStreamQuerySchema = z.object({
  cursor: z
    .string()
    .trim()
    .regex(/^\d+$/, "Cursor must be a numeric event id.")
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional()
});

export const notificationParamsSchema = z.object({
  id: z.string().uuid()
});

export const updateNotificationPreferencesSchema = z.object({
  in_app_enabled: z.coerce.boolean().default(true),
  email_enabled: z.coerce.boolean().default(false),
  sms_enabled: z.coerce.boolean().default(false),
  room_invites_enabled: z.coerce.boolean().default(true),
  match_updates_enabled: z.coerce.boolean().default(true),
  marketing_enabled: z.coerce.boolean().default(false)
});

export const createRoomInviteSchema = z.object({
  match_room_id: z.string().uuid().optional(),
  match_room_code: z.string().trim().min(4).max(16).regex(/^[A-Za-z0-9]+$/, "Room code may only contain letters and numbers.").optional(),
  invitee_user_id: z.string().trim().min(2).max(160).optional(),
  invitee_username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[A-Za-z0-9_]+$/, "Username may only contain letters, numbers, and underscores.")
    .optional(),
  message: z.string().trim().min(2).max(240).optional()
})
  .refine((value) => value.match_room_id || value.match_room_code, {
    message: "Match room id or room code is required.",
    path: ["match_room_code"]
  })
  .refine((value) => value.invitee_user_id || value.invitee_username, {
    message: "Invitee user id or username is required.",
    path: ["invitee_username"]
  });

export const inviteQuerySchema = z.object({
  status: z.enum(["pending", "accepted", "declined", "expired", "cancelled"]).optional()
});

export const inviteParamsSchema = z.object({
  id: z.string().uuid()
});

export const respondInviteSchema = z.object({
  response: z.enum(["accepted", "declined"])
});

export const leaderboardQuerySchema = z.object({
  game_slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  campus: z.string().trim().min(2).max(120).optional(),
  region: z.string().trim().min(2).max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const announcementQuerySchema = z.object({
  scope: z.enum(["platform", "tournament"]).optional(),
  tournament_id: z.string().uuid().optional(),
  category: z.enum(["announcement", "tournament_update", "winner_post", "maintenance", "incident", "sponsor_note"]).optional(),
  priority: z.enum(["low", "normal", "high", "critical"]).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

const announcementUrlSchema = z.string().trim().url().max(500).optional();

const announcementPayloadSchema = z.object({
  scope: z.enum(["platform", "tournament"]),
  tournament_id: z.string().uuid().optional(),
  game_id: z.string().uuid().optional(),
  category: z.enum(["announcement", "tournament_update", "winner_post", "maintenance", "incident", "sponsor_note"]).default("announcement"),
  priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
  title: z.string().trim().min(3).max(140),
  summary: z.string().trim().min(8).max(280),
  body: z.string().trim().min(12).max(4000),
  cta_label: z.string().trim().min(2).max(40).optional(),
  cta_url: announcementUrlSchema,
  publish_now: z.coerce.boolean().default(false)
});

export const createAnnouncementSchema = announcementPayloadSchema.superRefine((value, ctx) => {
  if (value.scope === "tournament" && !value.tournament_id) {
    ctx.addIssue({ code: "custom", path: ["tournament_id"], message: "Tournament announcements require a tournament." });
  }
  if (value.scope === "platform" && value.tournament_id) {
    ctx.addIssue({ code: "custom", path: ["tournament_id"], message: "Platform announcements cannot target a tournament." });
  }
  if ((value.cta_label && !value.cta_url) || (!value.cta_label && value.cta_url)) {
    ctx.addIssue({ code: "custom", path: ["cta_label"], message: "CTA label and URL must be provided together." });
  }
});

export const updateAnnouncementSchema = announcementPayloadSchema.omit({
  scope: true,
  tournament_id: true,
  publish_now: true
});

export const announcementParamsSchema = z.object({
  announcementId: z.string().uuid()
});

const livestreamTargetTypeSchema = z.enum(["tournament", "match_room"]);
const livestreamProviderSchema = z.enum(["youtube", "twitch", "facebook", "tiktok", "kick", "generic"]);
const livestreamVisibilitySchema = z.enum(["public", "participants"]);

export const livestreamQuerySchema = z.object({
  target_type: livestreamTargetTypeSchema,
  tournament_id: z.string().uuid().optional(),
  match_room_id: z.string().uuid().optional()
}).superRefine((value, ctx) => {
  if (value.target_type === "tournament" && !value.tournament_id) {
    ctx.addIssue({ code: "custom", path: ["tournament_id"], message: "Tournament livestreams require a tournament." });
  }
  if (value.target_type === "match_room" && !value.match_room_id) {
    ctx.addIssue({ code: "custom", path: ["match_room_id"], message: "Match livestreams require a match room." });
  }
});

const livestreamPayloadSchema = z.object({
  target_type: livestreamTargetTypeSchema,
  tournament_id: z.string().uuid().optional(),
  match_room_id: z.string().uuid().optional(),
  provider: livestreamProviderSchema,
  visibility: livestreamVisibilitySchema.default("public"),
  title: z.string().trim().min(3).max(140),
  stream_url: z.string().trim().url().max(500),
  display_order: z.coerce.number().int().min(0).max(100).default(0),
  is_featured: z.coerce.boolean().default(false)
});

export const createLivestreamSchema = livestreamPayloadSchema.superRefine((value, ctx) => {
  if (value.target_type === "tournament" && !value.tournament_id) {
    ctx.addIssue({ code: "custom", path: ["tournament_id"], message: "Tournament livestreams require a tournament." });
  }
  if (value.target_type === "match_room" && !value.match_room_id) {
    ctx.addIssue({ code: "custom", path: ["match_room_id"], message: "Match livestreams require a match room." });
  }
});

export const updateLivestreamSchema = livestreamPayloadSchema.omit({
  target_type: true,
  tournament_id: true,
  match_room_id: true
});

export const livestreamParamsSchema = z.object({
  livestreamId: z.string().uuid()
});

export const clanQuerySchema = leaderboardQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export const clanParamsSchema = z.object({
  clanIdOrSlug: z.string().trim().min(2).max(120).regex(/^[A-Za-z0-9-]+$/)
});

const clanImageUrlSchema = z.string().trim().url().max(500).optional();

export const upsertClanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  tag: z.string().trim().min(2).max(12).regex(/^[A-Za-z0-9]+$/, "Clan tag may only contain letters and numbers.").optional(),
  description: z.string().trim().min(2).max(500).optional(),
  region: z.string().trim().min(2).max(40).default("NG"),
  city: z.string().trim().min(2).max(80).optional(),
  campus: z.string().trim().min(2).max(120).optional(),
  avatar_url: clanImageUrlSchema,
  banner_url: clanImageUrlSchema,
  visibility: z.enum(["public", "invite_only", "hidden"]).default("public"),
  game_focus: z.array(z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/)).min(1).max(8)
});

export const leaderboardPlayerParamsSchema = z.object({
  userId: z.string().trim().min(1).max(160)
});

export const highlightsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(24).optional()
});

export const tournamentWinnerParamsSchema = z.object({
  tournamentId: z.string().uuid()
});

export const matchWinnerParamsSchema = z.object({
  matchRoomId: z.string().uuid()
});

export const createFeedItemSchema = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(500),
  event_type: z.string().trim().min(2).max(80),
  match_room_id: z.string().uuid().optional()
});
