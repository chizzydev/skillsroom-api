import { createHash } from "node:crypto";
import { dbPool } from "../config/db.js";
import { env } from "../config/env.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { communityQueries } from "../db/queries/communityQueries.js";
import { communityMessagingQueries, type ChatAttachment, type ChatChannel, type ChatDmRequest, type ChatMessage, type ChatPinnedMessage, type ChatPoll, type ChatPresence, type ChatUserBlock } from "../db/queries/communityMessagingQueries.js";
import { gameQueries } from "../db/queries/gameQueries.js";
import { matchRoomQueries } from "../db/queries/matchRoomQueries.js";
import { profileQueries } from "../db/queries/profileQueries.js";
import { riskQueries } from "../db/queries/riskQueries.js";
import { tournamentQueries } from "../db/queries/tournamentQueries.js";
import type { Queryable } from "../db/dbTypes.js";
import type { AuthenticatedUser } from "../types/auth.js";
import type { JsonRecord } from "../types/domain.js";
import { AppError } from "../utils/AppError.js";
import { normalizeUsername } from "../utils/identity.js";
import { logger } from "../utils/logger.js";
import { chatPushNotificationService } from "./chatPushNotificationService.js";
import { realtimeEventService } from "./realtimeEventService.js";
import { securityEventService } from "./securityEventService.js";

const GLOBAL_LOBBY_SLUG = "global_lobby";
const MESSAGE_MAX_LENGTH = 5000;
const DUPLICATE_WINDOW_MS = 45_000;
const USER_BURST_WINDOW_MS = 30_000;
const USER_BURST_LIMIT = 8;
const URL_WINDOW_MS = 10 * 60_000;
const URL_LIMIT = 2;
const NEW_ACCOUNT_COOLDOWN_MS = 10 * 60_000;
const ALLOWED_REACTIONS = new Set(["like", "gg", "fire", "clap", "trophy", "heart", "laugh", "wow", "sad", "angry", "hundred", "game"]);

const blockedMessagePhrases = [
  "free money",
  "telegram pump",
  "whatsapp admin",
  "airdrop claim",
  "betting odds",
  "crypto giveaway"
];

type MessageView = Omit<ChatMessage, "body_hash" | "metadata"> & {
  sender_label: string;
  editable_until: string | null;
  attachments: AttachmentView[];
  metadata?: JsonRecord;
  bookmarked_by_me: boolean;
  thread_reply_count: number;
  poll: ChatPoll | null;
};

type AttachmentView = Pick<ChatAttachment, "id" | "channel_id" | "message_id" | "attachment_type" | "status" | "mime_type" | "byte_size" | "width" | "height" | "original_name" | "alt_text" | "created_at"> & {
  uploader_label: string;
};

type PresenceView = Omit<ChatPresence, "metadata"> & {
  label: string;
  is_online: boolean;
  is_typing: boolean;
};

type DmRequestView = Omit<ChatDmRequest, "metadata"> & {
  requester_label: string;
  recipient_label: string;
};

type UserBlockView = Omit<ChatUserBlock, "metadata"> & {
  blocker_label: string;
  blocked_label: string;
};

type PinnedMessageView = Omit<ChatPinnedMessage, "metadata"> & {
  sender_label: string;
};

type MessageCursor = { created_at: string; id: string };

function encodeMessageCursor(message: Pick<ChatMessage, "created_at" | "id">) {
  return Buffer.from(JSON.stringify({ created_at: message.created_at, id: message.id } satisfies MessageCursor))
    .toString("base64url");
}

function decodeMessageCursor(value?: string | null): MessageCursor | null {
  if (!value) return null;
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<MessageCursor>;
    if (
      typeof decoded.created_at !== "string" ||
      Number.isNaN(Date.parse(decoded.created_at)) ||
      typeof decoded.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(decoded.id)
    ) throw new Error("invalid cursor");
    return { created_at: decoded.created_at, id: decoded.id };
  } catch {
    throw new AppError("Message cursor is invalid or expired.", 400, "CHAT_CURSOR_INVALID");
  }
}

function nextDay(value?: string | null) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString();
}

function sanitizeMessageBody(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function hashBody(value: string) {
  return createHash("sha256").update(value.toLowerCase()).digest("hex");
}

function safeSenderLabel(message: Pick<ChatMessage, "sender_display_name" | "sender_username" | "sender_user_id" | "message_kind">) {
  if (message.message_kind === "system") return "Skillsroom";
  return message.sender_display_name || message.sender_username || "Skillsroom player";
}

function attachmentView(attachment: ChatAttachment): AttachmentView {
  return {
    id: attachment.id,
    channel_id: attachment.channel_id,
    message_id: attachment.message_id,
    attachment_type: attachment.attachment_type,
    status: attachment.status,
    mime_type: attachment.mime_type,
    byte_size: attachment.byte_size,
    width: attachment.width,
    height: attachment.height,
    original_name: attachment.original_name,
    alt_text: attachment.alt_text,
    created_at: attachment.created_at,
    uploader_label: attachment.uploader_display_name || attachment.uploader_username || "Skillsroom player"
  };
}

function messageView(message: ChatMessage, attachments: ChatAttachment[] = [], extras?: { bookmarked?: boolean; threadReplyCount?: number; poll?: ChatPoll | null }): MessageView {
  const { body_hash: _bodyHash, metadata, ...rest } = message;
  const deleted = message.status === "deleted";
  return {
    ...rest,
    body: deleted ? "This message was deleted." : message.body,
    mentions: deleted ? [] : message.mentions,
    link_preview: deleted ? {} : message.link_preview,
    reactions: deleted ? [] : message.reactions,
    metadata,
    attachments: deleted ? [] : attachments.map(attachmentView),
    bookmarked_by_me: Boolean(extras?.bookmarked),
    thread_reply_count: extras?.threadReplyCount ?? 0,
    poll: deleted ? null : extras?.poll ?? null,
    sender_label: safeSenderLabel(message),
    editable_until: !deleted && message.message_kind === "user"
      ? new Date(new Date(message.created_at).getTime() + env.CHAT_MESSAGE_EDIT_WINDOW_MINUTES * 60_000).toISOString()
      : null
  };
}

async function messageViews(messages: ChatMessage[], db: Queryable, viewerUserId?: string | null) {
  const attachments = await communityMessagingQueries.listAttachmentsForMessages(messages.map((message) => message.id), db);
  const threadCounts = await communityMessagingQueries.threadReplyCounts(messages.map((message) => message.id), db);
  const bookmarks = viewerUserId ? await communityMessagingQueries.bookmarkedMessageIds(viewerUserId, messages.map((message) => message.id), db) : new Set<string>();
  const polls = viewerUserId ? await communityMessagingQueries.listPollsForMessages(messages.map((message) => message.id), viewerUserId, db) : [];
  const pollsByMessage = new Map(polls.map((poll) => [poll.message_id, poll]));
  const byMessage = new Map<string, ChatAttachment[]>();
  for (const attachment of attachments) {
    if (!attachment.message_id) continue;
    byMessage.set(attachment.message_id, [...(byMessage.get(attachment.message_id) ?? []), attachment]);
  }
  return messages.map((message) => messageView(message, byMessage.get(message.id) ?? [], {
    bookmarked: bookmarks.has(message.id),
    threadReplyCount: threadCounts.get(message.id) ?? 0,
    poll: pollsByMessage.get(message.id) ?? null
  }));
}

function presenceView(row: ChatPresence): PresenceView {
  const { metadata: _metadata, ...rest } = row;
  const now = Date.now();
  return {
    ...rest,
    label: row.display_name || row.username || "Skillsroom player",
    is_online: new Date(row.last_seen_at).getTime() >= now - 90_000,
    is_typing: row.typing_until ? new Date(row.typing_until).getTime() > now : false
  };
}

function presenceSummary(rows: ChatPresence[]) {
  const views = rows.map(presenceView);
  return {
    online_count: views.filter((row) => row.is_online).length,
    active: views.filter((row) => row.is_online).slice(0, 12),
    typing: views.filter((row) => row.is_typing).slice(0, 8)
  };
}

function dmRequestView(row: ChatDmRequest): DmRequestView {
  const { metadata: _metadata, ...rest } = row;
  return {
    ...rest,
    requester_label: row.requester_display_name || row.requester_username || "Skillsroom player",
    recipient_label: row.recipient_display_name || row.recipient_username || "Skillsroom player"
  };
}

function dmParticipantLabel(row: ChatDmRequest, userId: string) {
  if (row.requester_user_id === userId) return row.requester_display_name || row.requester_username || "A Skillsroom player";
  if (row.recipient_user_id === userId) return row.recipient_display_name || row.recipient_username || "A Skillsroom player";
  return "A Skillsroom player";
}

async function recordChatSecurityEvent(input: Parameters<typeof securityEventService.record>[0]) {
  try {
    await securityEventService.record(input);
  } catch (error) {
    logger.warn({ err: error, event: input.event }, "Chat security audit side effect failed after core action committed.");
  }
}

function userBlockView(row: ChatUserBlock): UserBlockView {
  const { metadata: _metadata, ...rest } = row;
  return {
    ...rest,
    blocker_label: row.blocker_display_name || row.blocker_username || "Skillsroom player",
    blocked_label: row.blocked_display_name || row.blocked_username || "Skillsroom player"
  };
}

function pinnedMessageView(row: ChatPinnedMessage): PinnedMessageView {
  const { metadata: _metadata, ...rest } = row;
  return {
    ...rest,
    sender_label: row.sender_display_name || row.sender_username || "Skillsroom"
  };
}

function canUseChannel(channel: ChatChannel) {
  return channel.status !== "archived";
}

function isOperator(actor: AuthenticatedUser) {
  return ["support", "moderator", "admin", "owner"].includes(actor.role);
}

function isModerator(actor: AuthenticatedUser) {
  return ["moderator", "admin", "owner"].includes(actor.role);
}

function activeLockdown(channel: ChatChannel) {
  if (!channel.lockdown_until) return null;
  const until = new Date(channel.lockdown_until);
  return until.getTime() > Date.now() ? until : null;
}

async function enforceChannelSendControls(channel: ChatChannel, actor: AuthenticatedUser, db: Queryable) {
  if (isModerator(actor)) return;
  const lockdownUntil = activeLockdown(channel);
  if (lockdownUntil) {
    throw new AppError(
      `This channel is locked until ${lockdownUntil.toLocaleString("en-NG")}.`,
      423,
      "CHAT_CHANNEL_LOCKED",
      { lockdown_until: lockdownUntil.toISOString(), reason: channel.lockdown_reason ?? null }
    );
  }
  if (channel.slow_mode_seconds > 0) {
    const lastMessage = await communityMessagingQueries.findLastVisibleMessageByUser({ channelId: channel.id, senderUserId: actor.id }, db);
    if (lastMessage) {
      const nextAllowedAt = new Date(new Date(lastMessage.created_at).getTime() + channel.slow_mode_seconds * 1000);
      if (nextAllowedAt.getTime() > Date.now()) {
        throw new AppError(
          `Slow mode is on. You can send again in ${Math.ceil((nextAllowedAt.getTime() - Date.now()) / 1000)} seconds.`,
          429,
          "CHAT_SLOW_MODE_COOLDOWN",
          { retry_after_seconds: Math.ceil((nextAllowedAt.getTime() - Date.now()) / 1000), next_allowed_at: nextAllowedAt.toISOString() }
        );
      }
    }
  }
}

function containsUrl(value: string) {
  return /(https?:\/\/|www\.|\.com\b|\.gg\b|\.io\b|\.xyz\b)/i.test(value);
}

function firstSafeLinkPreview(value: string): JsonRecord {
  const match = value.match(/https:\/\/[^\s<>"']+/i);
  if (!match) return {};
  try {
    const parsed = new URL(match[0]);
    const hostname = parsed.hostname.toLowerCase();
    const blockedHost =
      hostname === "localhost" ||
      hostname.endsWith(".local") ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) ||
      hostname.startsWith("10.") ||
      hostname.startsWith("127.") ||
      hostname.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || blockedHost) return {};
    return {
      url: parsed.toString().slice(0, 500),
      host: hostname,
      title: hostname,
      safety: "https_host_only_no_remote_fetch"
    };
  } catch {
    return {};
  }
}

function extractMentionNames(value: string) {
  return Array.from(new Set(
    Array.from(value.matchAll(/(^|[\s([{])@([A-Za-z0-9_]{3,24})\b/g))
      .map((match) => match[2])
      .filter((name): name is string => Boolean(name))
      .map((name) => name.toLowerCase())
  )).slice(0, 8);
}

function blockedPhrase(value: string) {
  const normalized = value.toLowerCase();
  return blockedMessagePhrases.find((phrase) => normalized.includes(phrase)) ?? null;
}

function slugifyChannel(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 72);
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function defaultUsernameSeed(actor: AuthenticatedUser) {
  const emailLocal = actor.email?.split("@")[0] ?? "";
  const normalized = normalizeUsername(emailLocal);
  if (normalized.length >= 3) return normalized.slice(0, 24);
  const idSeed = normalizeUsername(actor.id).slice(0, 10);
  return `player${idSeed}`.slice(0, 24);
}

async function ensureActorProfile(actor: AuthenticatedUser, displayName: string | null, db: Queryable) {
  const existing = await profileQueries.findProfileByUserId(actor.id, db);
  if (existing) return existing;

  const base = defaultUsernameSeed(actor);
  let username = base;
  let normalized = normalizeUsername(username);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const owner = await profileQueries.findProfileByUsernameNormalized(normalized, db);
    if (!owner || owner.user_id === actor.id) break;
    const suffix = normalizeUsername(createHash("sha1").update(`${actor.id}:${attempt}`).digest("hex")).slice(0, 4);
    username = `${base.slice(0, Math.max(3, 24 - suffix.length - 1))}_${suffix}`;
    normalized = normalizeUsername(username);
  }
  const owner = await profileQueries.findProfileByUsernameNormalized(normalized, db);
  if (owner && owner.user_id !== actor.id) {
    const suffix = normalizeUsername(createHash("sha1").update(actor.id).digest("hex")).slice(0, 10);
    username = `player_${suffix}`;
    normalized = normalizeUsername(username);
  }

  return profileQueries.upsertProfile(
    {
      userId: actor.id,
      username,
      usernameNormalized: normalized,
      displayName: displayName ?? username,
      region: "NG",
      timezone: "Africa/Lagos",
      visibility: "room_participants",
      metadata: { source: "messaging_identity_backfill" }
    },
    db
  );
}

async function ensureActor(actor: AuthenticatedUser, db: Queryable) {
  if (actor.status !== "active") {
    throw new AppError("Your account is not active for community messaging.", 403, "CHAT_ACCOUNT_NOT_ACTIVE");
  }

  const appUser = await appUserQueries.upsert(
    {
      id: actor.id,
      email: actor.email,
      role: actor.role,
      status: actor.status
    },
    db
  );
  await ensureActorProfile(actor, appUser.display_name, db);
  return appUser;
}

async function requireChannelAccess(channelIdOrSlug: string, actor: AuthenticatedUser, db: Queryable) {
  const channel = channelIdOrSlug === GLOBAL_LOBBY_SLUG
    ? await communityMessagingQueries.findChannelBySlug(GLOBAL_LOBBY_SLUG, db)
    : isUuid(channelIdOrSlug)
      ? await communityMessagingQueries.findChannelById(channelIdOrSlug, db)
      : await communityMessagingQueries.findChannelBySlug(channelIdOrSlug, db);

  if (!channel) throw new AppError("Chat channel was not found.", 404, "CHAT_CHANNEL_NOT_FOUND");
  if (!canUseChannel(channel)) throw new AppError("This chat channel is not available.", 409, "CHAT_CHANNEL_UNAVAILABLE");

  let membership = await communityMessagingQueries.findMembership(channel.id, actor.id, db);
  const operator = isOperator(actor);
  let targetAccess = false;

  if (channel.channel_type === "tournament" && channel.tournament_id) {
    const detail = await tournamentQueries.findDetailById(channel.tournament_id, db);
    targetAccess = Boolean(
      detail && (
        detail.created_by_user_id === actor.id ||
        detail.hosts.some((host) => host.user_id === actor.id && host.status === "active") ||
        detail.entries.some((entry) => entry.captain_user_id === actor.id) ||
        detail.entry_members.some((member) => member.user_id === actor.id && member.status === "active")
      )
    );
  }

  if (channel.channel_type === "match_room" && channel.match_room_id) {
    const room = await matchRoomQueries.findById(channel.match_room_id, db);
    const participant = await matchRoomQueries.findParticipant(channel.match_room_id, actor.id, db);
    targetAccess = Boolean(room?.created_by_user_id === actor.id || participant?.participant_status === "joined");
  }

  if (channel.channel_type === "dm") {
    targetAccess = Boolean(membership);
  }

  const shouldAutoJoin =
    channel.slug === GLOBAL_LOBBY_SLUG ||
    channel.visibility === "public" ||
    channel.channel_type === "game" ||
    targetAccess ||
    operator;

  if (!membership && shouldAutoJoin) {
    membership = await communityMessagingQueries.upsertMembership(
      { channelId: channel.id, userId: actor.id, metadata: { source: "channel_access", channel_type: channel.channel_type } },
      db
    );
  }

  if (channel.visibility !== "public" && !membership && !targetAccess && !operator) {
    throw new AppError("You do not have access to this chat channel.", 403, "CHAT_CHANNEL_FORBIDDEN");
  }

  if (membership?.status === "blocked" || membership?.status === "removed") {
    throw new AppError("You cannot access this chat channel.", 403, "CHAT_CHANNEL_FORBIDDEN");
  }

  if (membership?.status === "muted" && membership.muted_until && new Date(membership.muted_until).getTime() > Date.now()) {
    const enrichedChannel = (await communityMessagingQueries.listChannelsForUser(actor.id, db))
      .find((item) => item.id === channel.id) ?? channel;
    return { channel: enrichedChannel, membership, muted: true };
  }

  const enrichedChannel = (await communityMessagingQueries.listChannelsForUser(actor.id, db))
    .find((item) => item.id === channel.id) ?? channel;
  return { channel: enrichedChannel, membership, muted: false };
}

async function ensureTargetChannel(
  actor: AuthenticatedUser,
  input: { channelType: "game" | "tournament" | "match_room"; gameSlug?: string; gameId?: string; tournamentId?: string; matchRoomId?: string },
  db: Queryable
) {
  if (input.channelType === "game") {
    const game = input.gameId
      ? await gameQueries.findById(input.gameId, db)
      : input.gameSlug
        ? await gameQueries.findBySlug(input.gameSlug, db)
        : null;
    if (!game || game.status !== "active") throw new AppError("Game was not found.", 404, "GAME_NOT_FOUND");
    const existing = await communityMessagingQueries.findChannelByTarget({ channelType: "game", gameId: game.id }, db);
    if (existing) return existing;
    return communityMessagingQueries.createChannel(
      {
        slug: `game_${slugifyChannel(game.slug)}`,
        channelType: "game",
        visibility: "public",
        title: game.name,
        description: `Community channel for ${game.name} players.`,
        gameId: game.id,
        createdByUserId: actor.id,
        metadata: { source: "game_channel_ensure", game_slug: game.slug }
      },
      db
    );
  }

  if (input.channelType === "tournament") {
    if (!input.tournamentId) throw new AppError("Tournament channel requires a tournament.", 400, "CHAT_TOURNAMENT_REQUIRED");
    const tournament = await tournamentQueries.findById(input.tournamentId, db);
    if (!tournament) throw new AppError("Tournament was not found.", 404, "TOURNAMENT_NOT_FOUND");
    const existing = await communityMessagingQueries.findChannelByTarget({ channelType: "tournament", tournamentId: tournament.id }, db);
    if (existing) return existing;
    return communityMessagingQueries.createChannel(
      {
        slug: `tournament_${slugifyChannel(tournament.slug || tournament.id)}`,
        channelType: "tournament",
        visibility: "members",
        title: tournament.title,
        description: "Tournament channel for hosts and registered players.",
        tournamentId: tournament.id,
        gameId: tournament.game_id,
        createdByUserId: actor.id,
        metadata: { source: "tournament_channel_ensure", tournament_slug: tournament.slug }
      },
      db
    );
  }

  if (!input.matchRoomId) throw new AppError("Room channel requires a match room.", 400, "CHAT_MATCH_ROOM_REQUIRED");
  const room = await matchRoomQueries.findById(input.matchRoomId, db);
  if (!room) throw new AppError("Match room was not found.", 404, "MATCH_ROOM_NOT_FOUND");
  const existing = await communityMessagingQueries.findChannelByTarget({ channelType: "match_room", matchRoomId: room.id }, db);
  if (existing) return existing;
  return communityMessagingQueries.createChannel(
    {
      slug: `room_${slugifyChannel(room.room_code || room.id)}`,
      channelType: "match_room",
      visibility: "members",
      title: room.title || `Room ${room.room_code}`,
      description: "Room channel for match participants and operators.",
      matchRoomId: room.id,
      gameId: room.game_id,
      createdByUserId: actor.id,
      metadata: { source: "match_room_channel_ensure", room_code: room.room_code }
    },
    db
  );
}

async function hydrateMessages(messages: ChatMessage[], db: Queryable) {
  if (!messages.length) return [];
  const ids = messages.map((message) => message.id);
  const result = await db.query<ChatMessage>(
    `SELECT
       msg.*,
       CASE
         WHEN au.status = 'active'
           AND COALESCE(au.moderation_status, 'clear') NOT IN ('restricted', 'suspended', 'banned')
         THEN pp.username
         ELSE NULL
       END AS sender_username,
       CASE
         WHEN au.status = 'active'
           AND COALESCE(au.moderation_status, 'clear') NOT IN ('restricted', 'suspended', 'banned')
         THEN COALESCE(pp.display_name, au.display_name)
         ELSE NULL
       END AS sender_display_name
     FROM chat_messages msg
     LEFT JOIN app_users au ON au.id = msg.sender_user_id
     LEFT JOIN player_profiles pp ON pp.user_id = msg.sender_user_id
     WHERE msg.id = ANY($1::uuid[])
     ORDER BY msg.created_at ASC, msg.id ASC`,
    [ids]
  );
  return result.rows;
}

async function resolveMentions(body: string, db: Queryable) {
  const names = extractMentionNames(body);
  const mentions: Array<{ userId: string; text: string; label: string }> = [];
  for (const name of names) {
    const user = await communityMessagingQueries.findPublicUserByUsername(name, db);
    if (user?.user_id) {
      mentions.push({
        userId: user.user_id,
        text: `@${user.username ?? name}`,
        label: user.display_name || user.username || "Skillsroom player"
      });
    }
  }
  return mentions;
}

export const communityMessagingService = {
  listChannels: async (actor: AuthenticatedUser) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const lobby = await communityMessagingQueries.findChannelBySlug(GLOBAL_LOBBY_SLUG, client);
      if (lobby) {
        await communityMessagingQueries.upsertMembership(
          { channelId: lobby.id, userId: actor.id, metadata: { source: "channel_list" } },
          client
        );
      }
      const games = await gameQueries.listActive(client);
      for (const game of games) {
        await ensureTargetChannel(actor, { channelType: "game", gameId: game.id }, client);
      }
      const channels = await communityMessagingQueries.listChannelsForUser(actor.id, client);
      await client.query("COMMIT");
      return { channels };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  channelControls: async (actor: AuthenticatedUser, channelIdOrSlug: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel, membership } = await requireChannelAccess(channelIdOrSlug, actor, client);
      return {
        channel,
        controls: {
          notification_level: membership?.notification_level ?? "all",
          dm_notification_level: membership?.dm_notification_level ?? "all",
          push_enabled: membership?.push_enabled ?? false,
          slow_mode_seconds: channel.slow_mode_seconds ?? 0,
          lockdown_until: channel.lockdown_until,
          lockdown_reason: channel.lockdown_reason,
          can_manage_channel: isModerator(actor)
        }
      };
    } finally {
      client.release();
    }
  },

  updateChannelNotificationControls: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    input: { notificationLevel: "all" | "mentions" | "none"; dmNotificationLevel?: "all" | "mentions" | "none"; pushEnabled: boolean }
  ) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const membership = await communityMessagingQueries.updateMembershipControls(
        {
          channelId: channel.id,
          userId: actor.id,
          notificationLevel: input.notificationLevel,
          dmNotificationLevel: input.dmNotificationLevel ?? input.notificationLevel,
          pushEnabled: input.pushEnabled
        },
        client
      );
      return { channel, membership };
    } finally {
      client.release();
    }
  },

  updateChannelControls: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    input: { slowModeSeconds: number; lockdownMinutes?: number; lockdownReason?: string | null; unlock?: boolean }
  ) => {
    if (!isModerator(actor)) throw new AppError("Moderator access is required.", 403, "CHAT_CHANNEL_CONTROL_FORBIDDEN");
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const existingLockdown = activeLockdown(channel);
      const lockdownUntil = input.unlock
        ? null
        : input.lockdownMinutes
          ? new Date(Date.now() + input.lockdownMinutes * 60_000)
          : existingLockdown;
      const updated = await communityMessagingQueries.updateChannelControls(
        {
          channelId: channel.id,
          slowModeSeconds: input.slowModeSeconds,
          lockdownUntil,
          lockdownReason: lockdownUntil ? input.lockdownReason ?? channel.lockdown_reason ?? "Temporarily locked by the moderation team." : null,
          lockedByUserId: lockdownUntil ? channel.locked_by_user_id ?? actor.id : null
        },
        client
      );
      if (Boolean(existingLockdown) !== Boolean(lockdownUntil) || input.lockdownMinutes) {
        await communityMessagingQueries.createModerationEvent(
          {
            channelId: channel.id,
            actorUserId: actor.id,
            eventType: lockdownUntil ? "channel_locked" : "channel_unlocked",
            reason: lockdownUntil ? updated.lockdown_reason : "Channel lockdown removed.",
            metadata: {
              slow_mode_seconds: updated.slow_mode_seconds,
              lockdown_until: updated.lockdown_until
            }
          },
          client
        );
      }
      await realtimeEventService.emitForUsers(
        {
          userIds: await communityMessagingQueries.listChannelMemberUserIds(channel.id, client),
          actorUserId: actor.id,
          eventType: "chat.channel.controls.updated",
          entityType: "chat_channel",
          entityId: channel.id,
          payload: {
            channel_id: channel.id,
            channel_slug: channel.slug,
            slow_mode_seconds: updated.slow_mode_seconds,
            lockdown_until: updated.lockdown_until,
            lockdown_reason: updated.lockdown_reason
          }
        },
        client
      );
      await client.query("COMMIT");
      return { channel: updated };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  registerPushSubscription: async (
    actor: AuthenticatedUser,
    input: { endpoint: string; keys: JsonRecord; enabled: boolean; userAgent?: string | null }
  ) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const subscription = await communityMessagingQueries.upsertPushSubscription(
        { userId: actor.id, endpoint: input.endpoint, keys: input.keys, enabled: input.enabled, userAgent: input.userAgent },
        client
      );
      return { subscription };
    } finally {
      client.release();
    }
  },

  pushSubscriptions: async (actor: AuthenticatedUser) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      return {
        public_key: chatPushNotificationService.isConfigured() ? env.WEB_PUSH_PUBLIC_KEY : null,
        subscriptions: await communityMessagingQueries.listPushSubscriptionsForUser(actor.id, client)
      };
    } finally {
      client.release();
    }
  },

  createChannel: async (
    actor: AuthenticatedUser,
    input: {
      channelType: "game" | "tournament" | "match_room" | "group";
      title?: string;
      slug?: string;
      description?: string;
      visibility?: "public" | "members" | "private";
      gameId?: string;
      gameSlug?: string;
      tournamentId?: string;
      matchRoomId?: string;
    }
  ) => {
    if (!isModerator(actor)) throw new AppError("Moderator access is required to create community channels.", 403, "FORBIDDEN");
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const channel = input.channelType === "group"
        ? await communityMessagingQueries.createChannel(
            {
              slug: input.slug ? slugifyChannel(input.slug) : `community_${slugifyChannel(input.title ?? "channel")}_${Date.now().toString(36)}`,
              channelType: "group",
              visibility: input.visibility ?? "public",
              title: input.title ?? "Community channel",
              description: input.description,
              createdByUserId: actor.id,
              metadata: { source: "admin_created" }
            },
            client
          )
        : await ensureTargetChannel(
            actor,
            {
              channelType: input.channelType,
              gameId: input.gameId,
              gameSlug: input.gameSlug,
              tournamentId: input.tournamentId,
              matchRoomId: input.matchRoomId
            },
            client
          );

      await communityMessagingQueries.upsertMembership(
        { channelId: channel.id, userId: actor.id, metadata: { source: "channel_creator" } },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.chat_channels.changed",
          entityType: "chat_channel",
          entityId: channel.id,
          actorUserId: actor.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, channel_type: channel.channel_type }
        },
        client
      );
      await client.query("COMMIT");
      await securityEventService.record({
        event: "chat.channel.created",
        actor,
        message: "Chat channel created or ensured.",
        metadata: { channel_id: channel.id, channel_type: channel.channel_type, channel_slug: channel.slug }
      });
      return { channel };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  listMessages: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    filters: { before?: string | null; after?: string | null; cursor?: string | null; limit?: number }
  ) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const cursor = decodeMessageCursor(filters.cursor);
      const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
      const messages = await communityMessagingQueries.listMessages(
        {
          channelId: channel.id,
          before: filters.before,
          after: filters.after,
          cursorCreatedAt: cursor?.created_at,
          cursorId: cursor?.id,
          limit: limit + 1,
          viewerUserId: actor.id
        },
        client
      );
      const hasOlder = messages.length > limit;
      const visibleMessages = hasOlder ? messages.slice(1) : messages;
      const pinnedMessages = await communityMessagingQueries.listPinnedMessages(channel.id, client);
      const lastMessage = visibleMessages.at(-1);
      if (lastMessage && !filters.cursor && !filters.before) {
        await communityMessagingQueries.markRead({ channelId: channel.id, userId: actor.id, messageId: lastMessage.id }, client);
      }
      await communityMessagingQueries.upsertPresence({ channelId: channel.id, userId: actor.id, metadata: { source: "list_messages" } }, client);
      const presence = await communityMessagingQueries.listPresence(channel.id, client);
      await client.query("COMMIT");
      return {
        channel,
        messages: await messageViews(visibleMessages, client, actor.id),
        pinned_messages: pinnedMessages.map(pinnedMessageView),
        presence: presenceSummary(presence),
        page_info: {
          has_older: hasOlder,
          older_cursor: hasOlder && visibleMessages.length ? encodeMessageCursor(visibleMessages[0]!) : null
        },
        read_boundary: channel.membership_last_read_at ?? null
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  searchMessages: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    filters: {
      q?: string | null;
      user?: string | null;
      dateFrom?: string | null;
      dateTo?: string | null;
      mentions?: "any" | "me" | null;
      links?: boolean | null;
      pinned?: boolean | null;
      cursor?: string | null;
      limit?: number;
    }
  ) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const cursor = decodeMessageCursor(filters.cursor);
      const limit = Math.min(Math.max(filters.limit ?? 25, 1), 50);
      const messages = await communityMessagingQueries.searchMessages({
        channelId: channel.id,
        viewerUserId: actor.id,
        query: filters.q,
        sender: filters.user,
        dateFrom: filters.dateFrom ? `${filters.dateFrom}T00:00:00.000Z` : null,
        dateToExclusive: nextDay(filters.dateTo),
        mentions: filters.mentions,
        links: filters.links,
        pinned: filters.pinned,
        cursorCreatedAt: cursor?.created_at,
        cursorId: cursor?.id,
        limit: limit + 1
      }, client);
      const hasMore = messages.length > limit;
      const visibleMessages = hasMore ? messages.slice(0, limit) : messages;
      return {
        channel,
        messages: await messageViews(visibleMessages, client, actor.id),
        page_info: {
          has_more: hasMore,
          next_cursor: hasMore && visibleMessages.length
            ? encodeMessageCursor(visibleMessages[visibleMessages.length - 1]!)
            : null
        }
      };
    } finally {
      client.release();
    }
  },

  messageContext: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const target = await communityMessagingQueries.findMessageById(messageId, client);
      if (!target || target.channel_id !== channel.id || !["visible", "deleted"].includes(target.status)) {
        throw new AppError("Message could not be found in this channel.", 404, "CHAT_MESSAGE_NOT_FOUND");
      }
      const [older, newer] = await Promise.all([
        communityMessagingQueries.listMessages({
          channelId: channel.id,
          before: target.created_at,
          limit: 20,
          viewerUserId: actor.id
        }, client),
        communityMessagingQueries.listMessages({
          channelId: channel.id,
          after: target.created_at,
          limit: 20,
          viewerUserId: actor.id
        }, client)
      ]);
      const hydratedTarget = await communityMessagingQueries.findMessageById(messageId, client);
      const context = [...older, ...(hydratedTarget ? [hydratedTarget] : []), ...newer]
        .filter((message, index, all) => all.findIndex((item) => item.id === message.id) === index)
        .sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at));
      return { channel, target_message_id: messageId, messages: await messageViews(context, client, actor.id) };
    } finally {
      client.release();
    }
  },

  reserveAttachment: async (actor: AuthenticatedUser, channelIdOrSlug: string, originalName?: string | null) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel, muted } = await requireChannelAccess(channelIdOrSlug, actor, client);
      if (muted) throw new AppError("You are muted in this channel right now.", 403, "CHAT_MEMBER_MUTED");
      const attachment = await communityMessagingQueries.reserveAttachment({ channelId: channel.id, uploaderUserId: actor.id, originalName }, client);
      await client.query("COMMIT");
      return { channel, attachment: attachmentView(attachment) };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  },

  completeAttachment: async (actor: AuthenticatedUser, channelIdOrSlug: string, attachmentId: string, input: { attachmentType: ChatAttachment["attachment_type"]; storageKey: string; mimeType: ChatAttachment["mime_type"]; byteSize: number; width?: number | null; height?: number | null; sha256: string }) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      if (!new RegExp(`^chat-(?:image|media)-v1_${attachmentId}\\.`).test(input.storageKey)) {
        throw new AppError("Attachment storage identity is invalid.", 400, "CHAT_ATTACHMENT_STORAGE_INVALID");
      }
      const imageMime = input.mimeType === "image/jpeg" || input.mimeType === "image/png" || input.mimeType === "image/webp";
      if (input.attachmentType === "image" && !imageMime) {
        throw new AppError("Image attachments must be JPG, PNG, or WEBP.", 400, "CHAT_ATTACHMENT_TYPE_MISMATCH");
      }
      if (input.attachmentType === "document" && imageMime) {
        throw new AppError("Document attachments must use an approved document type.", 400, "CHAT_ATTACHMENT_TYPE_MISMATCH");
      }
      const attachment = await communityMessagingQueries.completeAttachment({ id: attachmentId, channelId: channel.id, uploaderUserId: actor.id, ...input }, client);
      if (!attachment) throw new AppError("Attachment upload expired or could not be completed.", 409, "CHAT_ATTACHMENT_COMPLETE_FAILED");
      return { channel, attachment: attachmentView(attachment) };
    } finally { client.release(); }
  },

  cancelAttachment: async (actor: AuthenticatedUser, channelIdOrSlug: string, attachmentId: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const attachment = await communityMessagingQueries.cancelAttachment(attachmentId, channel.id, actor.id, client);
      return { channel, attachment: attachment ? attachmentView(attachment) : null };
    } finally { client.release(); }
  },

  attachmentAccess: async (actor: AuthenticatedUser, channelIdOrSlug: string, attachmentId: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const attachment = await communityMessagingQueries.findAttachmentById(attachmentId, client);
      if (!attachment || attachment.channel_id !== channel.id || attachment.status !== "attached" || !attachment.storage_key) {
        throw new AppError("Attachment is unavailable.", 404, "CHAT_ATTACHMENT_NOT_FOUND");
      }
      return { channel, attachment: attachmentView(attachment), storage_key: attachment.storage_key };
    } finally { client.release(); }
  },

  listMedia: async (actor: AuthenticatedUser, channelIdOrSlug: string, input: { before?: string | null; limit?: number }) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const limit = Math.min(Math.max(input.limit ?? 30, 1), 60);
      const rows = await communityMessagingQueries.listChannelMedia(channel.id, input.before ?? null, limit + 1, client);
      const hasMore = rows.length > limit;
      const visible = hasMore ? rows.slice(0, limit) : rows;
      return { channel, attachments: visible.map(attachmentView), page_info: { has_more: hasMore, next_before: hasMore ? visible.at(-1)?.created_at ?? null : null } };
    } finally { client.release(); }
  },

  reportAttachment: async (actor: AuthenticatedUser, channelIdOrSlug: string, attachmentId: string, reason: string) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const attachment = await communityMessagingQueries.findAttachmentById(attachmentId, client);
      if (!attachment || attachment.channel_id !== channel.id || attachment.status !== "attached") throw new AppError("Attachment is unavailable.", 404, "CHAT_ATTACHMENT_NOT_FOUND");
      const event = await communityMessagingQueries.createModerationEvent({ channelId: channel.id, messageId: attachment.message_id, targetUserId: attachment.uploader_user_id, actorUserId: actor.id, eventType: "attachment_reported", reason, metadata: { attachment_id: attachment.id } }, client);
      await client.query("COMMIT");
      return { event };
    } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  },

  moderateAttachment: async (actor: AuthenticatedUser, channelIdOrSlug: string, attachmentId: string, status: "hidden" | "deleted", reason?: string | null) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const existing = await communityMessagingQueries.findAttachmentById(attachmentId, client);
      if (!existing || existing.channel_id !== channel.id) throw new AppError("Attachment is unavailable.", 404, "CHAT_ATTACHMENT_NOT_FOUND");
      if (status === "hidden" && !isOperator(actor)) throw new AppError("Moderator access is required.", 403, "CHAT_MODERATOR_REQUIRED");
      if (status === "deleted" && existing.uploader_user_id !== actor.id && !isOperator(actor)) throw new AppError("You can only delete your own attachment.", 403, "CHAT_ATTACHMENT_DELETE_FORBIDDEN");
      const attachment = await communityMessagingQueries.moderateAttachment({ id: attachmentId, status, actorUserId: actor.id }, client);
      if (!attachment) throw new AppError("Attachment could not be updated.", 409, "CHAT_ATTACHMENT_UPDATE_FAILED");
      await communityMessagingQueries.createModerationEvent({ channelId: channel.id, messageId: attachment.message_id, targetUserId: attachment.uploader_user_id, actorUserId: actor.id, eventType: status === "hidden" ? "attachment_hidden" : "attachment_deleted", reason: reason ?? null, metadata: { attachment_id: attachment.id } }, client);
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers({ userIds: recipientIds, actorUserId: actor.id, eventType: "chat.attachment.updated", entityType: "chat_attachment", entityId: attachment.id, payload: { channel_id: channel.id, channel_slug: channel.slug, attachment: attachmentView(attachment), message_id: attachment.message_id } }, client);
      await client.query("COMMIT");
      return { channel, attachment: attachmentView(attachment) };
    } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  },

  heartbeat: async (actor: AuthenticatedUser, channelIdOrSlug: string) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const before = await communityMessagingQueries.listPresence(channel.id, client);
      const wasOnline = before.some((row) => row.user_id === actor.id && new Date(row.last_seen_at).getTime() >= Date.now() - 90_000);
      await communityMessagingQueries.upsertPresence({ channelId: channel.id, userId: actor.id, metadata: { source: "heartbeat" } }, client);
      const presence = await communityMessagingQueries.listPresence(channel.id, client);
      const summary = presenceSummary(presence);
      if (!wasOnline) {
        const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
        await realtimeEventService.emitForUsers(
          {
            userIds: recipientIds,
            actorUserId: actor.id,
            eventType: "chat.presence.changed",
            entityType: "chat_channel",
            entityId: channel.id,
            payload: { channel_id: channel.id, channel_slug: channel.slug, online_count: summary.online_count }
          },
          client
        );
      }
      await client.query("COMMIT");
      return { channel, presence: summary };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  setTyping: async (actor: AuthenticatedUser, channelIdOrSlug: string, isTyping: boolean) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const typingUntil = isTyping ? new Date(Date.now() + 8000) : null;
      await communityMessagingQueries.setTyping({ channelId: channel.id, userId: actor.id, typingUntil }, client);
      const presence = await communityMessagingQueries.listPresence(channel.id, client);
      const summary = presenceSummary(presence);
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: "chat.typing.changed",
          entityType: "chat_channel",
          entityId: channel.id,
          payload: {
            channel_id: channel.id,
            channel_slug: channel.slug,
            user_id: actor.id,
            is_typing: isTyping,
            typing_until: typingUntil?.toISOString() ?? null,
            typing: summary.typing,
            online_count: summary.online_count
          }
        },
        client
      );
      await client.query("COMMIT");
      return { channel, presence: summary };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  markRead: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId?: string | null) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const membership = await communityMessagingQueries.markRead({ channelId: channel.id, userId: actor.id, messageId }, client);
      await communityMessagingQueries.upsertPresence({ channelId: channel.id, userId: actor.id, metadata: { source: "mark_read" } }, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: [actor.id],
          actorUserId: actor.id,
          eventType: "chat.channel.read",
          entityType: "chat_channel",
          entityId: channel.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, last_read_at: membership.last_read_at }
        },
        client
      );
      await client.query("COMMIT");
      return { channel, membership };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  presence: async (actor: AuthenticatedUser, channelIdOrSlug: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const presence = await communityMessagingQueries.listPresence(channel.id, client);
      return { channel, presence: presenceSummary(presence) };
    } finally {
      client.release();
    }
  },

  sendMessage: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    input: { body: string; clientMessageId?: string | null; replyToMessageId?: string | null; attachmentIds?: string[] }
  ) => {
    const body = sanitizeMessageBody(input.body);
    const attachmentIds = [...new Set(input.attachmentIds ?? [])];
      if (!body && !attachmentIds.length) throw new AppError("Message text or an attachment is required.", 400, "CHAT_MESSAGE_EMPTY");
    if (body.length > MESSAGE_MAX_LENGTH) {
      throw new AppError(`Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`, 400, "CHAT_MESSAGE_TOO_LONG");
    }

    const bodyHash = hashBody(body);
    const client = await dbPool.connect();
    let resolvedChannel: ChatChannel | null = null;
    try {
      await client.query("BEGIN");
      const appUser = await ensureActor(actor, client);
      const { channel, muted } = await requireChannelAccess(channelIdOrSlug, actor, client);
      resolvedChannel = channel;
      if (muted) throw new AppError("You are muted in this channel right now.", 403, "CHAT_MEMBER_MUTED");
      await enforceChannelSendControls(channel, actor, client);
      if (channel.channel_type === "dm" && !await communityMessagingQueries.findMembership(channel.id, actor.id, client)) {
        throw new AppError("You do not have access to this DM.", 403, "CHAT_DM_FORBIDDEN");
      }
      if (channel.channel_type === "dm") {
        const memberIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
        const otherUserId = memberIds.find((userId) => userId !== actor.id);
        if (otherUserId && await communityMessagingQueries.isBlockedBetween(actor.id, otherUserId, client)) {
          throw new AppError("DMs are blocked between these users.", 403, "CHAT_DM_BLOCKED");
        }
      }

      const blocked = body ? blockedPhrase(body) : null;
      if (blocked) {
        await communityMessagingQueries.createModerationEvent(
          {
            channelId: channel.id,
            targetUserId: actor.id,
            actorUserId: actor.id,
            eventType: "message_reported",
            reason: "Blocked phrase auto-filter.",
            metadata: { automated: true, blocked_phrase: blocked }
          },
          client
        );
        throw new AppError("That message cannot be posted. Please rewrite it without spam or unsafe promotion.", 400, "CHAT_MESSAGE_BLOCKED");
      }

      const accountAgeMs = Date.now() - new Date(appUser.created_at).getTime();
      if (!isOperator(actor) && accountAgeMs < NEW_ACCOUNT_COOLDOWN_MS && containsUrl(body)) {
        throw new AppError("New accounts cannot post links in chat yet.", 429, "CHAT_NEW_ACCOUNT_LINK_COOLDOWN");
      }

      const duplicate = body ? await communityMessagingQueries.findRecentDuplicate(
        {
          channelId: channel.id,
          senderUserId: actor.id,
          bodyHash,
          since: new Date(Date.now() - DUPLICATE_WINDOW_MS)
        },
        client
      ) : null;
      if (duplicate) throw new AppError("That message was already sent recently.", 409, "CHAT_DUPLICATE_MESSAGE");

      const recentCount = await communityMessagingQueries.countRecentMessagesForUser(
        {
          channelId: channel.id,
          senderUserId: actor.id,
          since: new Date(Date.now() - USER_BURST_WINDOW_MS)
        },
        client
      );
      if (recentCount >= USER_BURST_LIMIT) {
        throw new AppError("You are sending messages too quickly. Please slow down.", 429, "CHAT_RATE_LIMITED");
      }

      if (containsUrl(body)) {
        const recentUrlCount = await communityMessagingQueries.countRecentUrlMessagesForUser(
          {
            channelId: channel.id,
            senderUserId: actor.id,
            since: new Date(Date.now() - URL_WINDOW_MS)
          },
          client
        );
        if (recentUrlCount >= URL_LIMIT) {
          throw new AppError("You have shared enough links for now. Please wait before posting another URL.", 429, "CHAT_URL_RATE_LIMITED");
        }
      }

      let replyToMessageId: string | null = input.replyToMessageId ?? null;
      let threadRootMessageId: string | null = null;
      if (replyToMessageId) {
        const replyTo = await communityMessagingQueries.findMessageById(replyToMessageId, client);
        if (!replyTo || replyTo.channel_id !== channel.id || replyTo.status !== "visible") {
          throw new AppError("Reply target was not found in this channel.", 404, "CHAT_REPLY_TARGET_NOT_FOUND");
        }
        threadRootMessageId = replyTo.thread_root_message_id ?? replyTo.id;
      }
      const mentions = await resolveMentions(body, client);
      const linkPreview = firstSafeLinkPreview(body);

      const message = await communityMessagingQueries.createMessage(
        {
          channelId: channel.id,
          senderUserId: actor.id,
          body,
          bodyHash,
          clientMessageId: input.clientMessageId,
          replyToMessageId,
          threadRootMessageId,
          mentions: mentions.map((mention) => ({ user_id: mention.userId, text: mention.text, label: mention.label })),
          linkPreview,
          metadata: { source: "web" }
        },
        client
      );
      if (attachmentIds.length) {
        const claimed = await communityMessagingQueries.claimAttachments({ ids: attachmentIds, channelId: channel.id, uploaderUserId: actor.id, messageId: message.id }, client);
        if (claimed.length !== attachmentIds.length) throw new AppError("One or more images expired or are unavailable.", 409, "CHAT_ATTACHMENT_CLAIM_FAILED");
      }
      await communityMessagingQueries.insertMentions(
        { messageId: message.id, mentions: mentions.map((mention) => ({ userId: mention.userId, text: mention.text })) },
        client
      );
      await communityMessagingQueries.updateChannelLastMessage(
        { channelId: channel.id, messageId: message.id, messageCreatedAt: message.created_at },
        client
      );
      await communityMessagingQueries.markRead({ channelId: channel.id, userId: actor.id, messageId: message.id }, client);

      const hydrated = await communityMessagingQueries.findMessageById(message.id, client);
      const publicMessage = (await messageViews([hydrated ?? message], client, actor.id))[0]!;
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: "chat.message.created",
          entityType: "chat_message",
          entityId: message.id,
          payload: {
            channel_id: channel.id,
            channel_slug: channel.slug,
            message: publicMessage
          }
        },
        client
      );

      const mentionedUserIds = mentions.map((mention) => mention.userId).filter((userId) => userId !== actor.id);
      if (mentionedUserIds.length) {
        await realtimeEventService.emitForUsers(
          {
            userIds: mentionedUserIds,
            actorUserId: actor.id,
            eventType: "chat.message.mentioned",
            entityType: "chat_message",
            entityId: message.id,
            payload: {
              channel_id: channel.id,
              channel_slug: channel.slug,
              message_id: message.id,
              sender_label: publicMessage.sender_label
            }
          },
          client
        );
      }

      await client.query("COMMIT");
      void chatPushNotificationService.deliverMessage({
        channel,
        messageId: message.id,
        senderUserId: actor.id,
        senderLabel: publicMessage.sender_label,
        body: publicMessage.body,
        hasAttachments: attachmentIds.length > 0,
        mentionedUserIds
      }).catch((pushError) => {
        logger.warn({ err: pushError, channelId: channel.id, messageId: message.id }, "Chat push notification delivery failed.");
      });
      return { channel, message: publicMessage };
    } catch (error) {
      await client.query("ROLLBACK");
      if (error instanceof AppError) throw error;
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "23505"
      ) {
        if (resolvedChannel && input.clientMessageId) {
          const existing = await communityMessagingQueries.findMessageByClientId({
            channelId: resolvedChannel.id,
            senderUserId: actor.id,
            clientMessageId: input.clientMessageId
          }, client);
          if (existing) return { channel: resolvedChannel, message: (await messageViews([existing], client, actor.id))[0]! };
        }
        throw new AppError("That message was already received.", 409, "CHAT_CLIENT_MESSAGE_DUPLICATE");
      }
      throw error;
    } finally {
      client.release();
    }
  },

  editMessage: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string, input: { body: string }) => {
    const body = sanitizeMessageBody(input.body);
    if (!body) throw new AppError("Message text is required.", 400, "CHAT_MESSAGE_EMPTY");
    if (body.length > MESSAGE_MAX_LENGTH) {
      throw new AppError(`Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`, 400, "CHAT_MESSAGE_TOO_LONG");
    }

    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const appUser = await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const existing = await communityMessagingQueries.findMessageById(messageId, client);
      if (!existing || existing.channel_id !== channel.id || existing.status !== "visible") {
        throw new AppError("Chat message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      }
      if (existing.message_kind !== "user" || existing.sender_user_id !== actor.id) {
        throw new AppError("You can only edit your own messages.", 403, "CHAT_EDIT_NOT_ALLOWED");
      }
      const editDeadline = new Date(existing.created_at).getTime() + env.CHAT_MESSAGE_EDIT_WINDOW_MINUTES * 60_000;
      if (Date.now() > editDeadline) {
        throw new AppError(
          `Messages can only be edited for ${env.CHAT_MESSAGE_EDIT_WINDOW_MINUTES} minutes after sending.`,
          409,
          "CHAT_EDIT_WINDOW_EXPIRED"
        );
      }
      if (body === existing.body) {
        throw new AppError("The edited message is unchanged.", 409, "CHAT_MESSAGE_UNCHANGED");
      }

      const blocked = blockedPhrase(body);
      if (blocked) {
        throw new AppError("That message cannot be posted. Please rewrite it without spam or unsafe promotion.", 400, "CHAT_MESSAGE_BLOCKED");
      }
      const accountAgeMs = Date.now() - new Date(appUser.created_at).getTime();
      if (!isOperator(actor) && accountAgeMs < NEW_ACCOUNT_COOLDOWN_MS && containsUrl(body)) {
        throw new AppError("New accounts cannot post links in chat yet.", 429, "CHAT_NEW_ACCOUNT_LINK_COOLDOWN");
      }

      const bodyHash = hashBody(body);
      const duplicate = await communityMessagingQueries.findRecentDuplicate(
        { channelId: channel.id, senderUserId: actor.id, bodyHash, since: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
        client
      );
      if (duplicate && duplicate.id !== existing.id) {
        throw new AppError("That message was already sent recently.", 409, "CHAT_DUPLICATE_MESSAGE");
      }

      const mentions = await resolveMentions(body, client);
      const publicMentions = mentions.map((mention) => ({ user_id: mention.userId, text: mention.text, label: mention.label }));
      await communityMessagingQueries.recordMessageEdit(
        {
          messageId: existing.id,
          channelId: channel.id,
          editorUserId: actor.id,
          previousBody: existing.body,
          previousBodyHash: existing.body_hash,
          replacementBodyHash: bodyHash,
          metadata: { source: "author_edit", edit_number: existing.edit_count + 1 }
        },
        client
      );
      await communityMessagingQueries.updateMessageContent(
        { messageId: existing.id, body, bodyHash, mentions: publicMentions, linkPreview: firstSafeLinkPreview(body) },
        client
      );
      await communityMessagingQueries.replaceMentions(
        { messageId: existing.id, mentions: mentions.map((mention) => ({ userId: mention.userId, text: mention.text })) },
        client
      );

      const hydrated = await communityMessagingQueries.findMessageById(existing.id, client);
      if (!hydrated) throw new AppError("Edited message could not be loaded.", 500, "CHAT_MESSAGE_EDIT_FAILED");
      const publicMessage = (await messageViews([hydrated], client, actor.id))[0]!;
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: "chat.message.updated",
          entityType: "chat_message",
          entityId: existing.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, message: publicMessage }
        },
        client
      );
      await client.query("COMMIT");
      await securityEventService.record({
        event: "chat.message.edited",
        actor,
        targetUserId: actor.id,
        message: "Chat message edited.",
        metadata: { channel_id: channel.id, message_id: existing.id, edit_count: publicMessage.edit_count }
      });
      return { channel, message: publicMessage };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  reactToMessage: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    messageId: string,
    input: { reaction: string }
  ) => {
    const reaction = input.reaction.trim().toLowerCase();
    if (!ALLOWED_REACTIONS.has(reaction)) {
      throw new AppError("That reaction is not available.", 400, "CHAT_REACTION_UNSUPPORTED");
    }
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      if (!message || message.channel_id !== channel.id || message.status !== "visible") {
        throw new AppError("Chat message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      }
      const result = await communityMessagingQueries.toggleReaction(
        { messageId: message.id, userId: actor.id, reaction, metadata: { source: "web" } },
        client
      );
      const hydrated = await communityMessagingQueries.findMessageById(message.id, client);
      const publicMessage = (await messageViews([hydrated ?? message], client, actor.id))[0]!;
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: "chat.message.reaction.changed",
          entityType: "chat_message",
          entityId: message.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, message: publicMessage, reaction, action: result.action }
        },
        client
      );
      await client.query("COMMIT");
      return { message: publicMessage, action: result.action };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  pinMessage: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    messageId: string,
    input: { durationHours: 24 | 168 | 720 }
  ) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      if (!message || message.channel_id !== channel.id || message.status !== "visible") {
        throw new AppError("Chat message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      }
      if (message.sender_user_id !== actor.id && !isOperator(actor)) {
        throw new AppError("You can only pin your own messages.", 403, "CHAT_PIN_NOT_ALLOWED");
      }
      const expiresAt = new Date(Date.now() + input.durationHours * 60 * 60 * 1000);
      const pin = await communityMessagingQueries.pinMessage(
        { channelId: channel.id, messageId: message.id, actorUserId: actor.id, expiresAt, metadata: { source: "message_pin", duration_hours: input.durationHours } },
        client
      );
      const pinnedMessages = await communityMessagingQueries.listPinnedMessages(channel.id, client);
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: "chat.message.pinned",
          entityType: "chat_pinned_message",
          entityId: pin.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, message_id: message.id, pinned_messages: pinnedMessages.map(pinnedMessageView) }
        },
        client
      );
      await client.query("COMMIT");
      return { pin: pinnedMessageView(pin), pinned_messages: pinnedMessages.map(pinnedMessageView) };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  unpinMessage: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      const activePin = await communityMessagingQueries.findActivePin(channel.id, messageId, client);
      if (!activePin) throw new AppError("This message is not currently pinned.", 404, "CHAT_PIN_NOT_FOUND");
      if (activePin.pinned_by_user_id !== actor.id && message?.sender_user_id !== actor.id && !isOperator(actor)) {
        throw new AppError("You cannot unpin another player's message.", 403, "CHAT_UNPIN_NOT_ALLOWED");
      }
      const pin = await communityMessagingQueries.unpinMessage({ channelId: channel.id, messageId, actorUserId: actor.id }, client);
      const pinnedMessages = await communityMessagingQueries.listPinnedMessages(channel.id, client);
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: "chat.message.unpinned",
          entityType: "chat_pinned_message",
          entityId: pin?.id ?? messageId,
          payload: { channel_id: channel.id, channel_slug: channel.slug, message_id: messageId, pinned_messages: pinnedMessages.map(pinnedMessageView) }
        },
        client
      );
      await client.query("COMMIT");
      return { pin: pin ? pinnedMessageView(pin) : null, pinned_messages: pinnedMessages.map(pinnedMessageView) };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  createSystemMessage: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    input: { body: string; systemType: "tournament_win" | "room_completed" | "announcement"; metadata?: JsonRecord }
  ) => {
    if (!isOperator(actor)) throw new AppError("Operator access is required to post system chat messages.", 403, "FORBIDDEN");
    const body = sanitizeMessageBody(input.body);
    if (!body) throw new AppError("System message text is required.", 400, "CHAT_MESSAGE_EMPTY");
    if (body.length > MESSAGE_MAX_LENGTH) throw new AppError(`System message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`, 400, "CHAT_MESSAGE_TOO_LONG");
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.createMessage(
        {
          channelId: channel.id,
          senderUserId: null,
          messageKind: "system",
          body,
          bodyHash: hashBody(`${input.systemType}:${body}`),
          linkPreview: firstSafeLinkPreview(body),
          metadata: { source: "system", system_type: input.systemType, ...(input.metadata ?? {}) }
        },
        client
      );
      await communityMessagingQueries.updateChannelLastMessage({ channelId: channel.id, messageId: message.id, messageCreatedAt: message.created_at }, client);
      const hydrated = await communityMessagingQueries.findMessageById(message.id, client);
      const publicMessage = (await messageViews([hydrated ?? message], client, actor.id))[0]!;
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: "chat.system_message.created",
          entityType: "chat_message",
          entityId: message.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, message: publicMessage }
        },
        client
      );
      await client.query("COMMIT");
      return { channel, message: publicMessage };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  createDmRequest: async (
    actor: AuthenticatedUser,
    input: { recipientUserId?: string; recipientUsername?: string; introMessage?: string }
  ) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      let recipientUserId = input.recipientUserId;
      if (!recipientUserId && input.recipientUsername) {
        const recipient = await communityMessagingQueries.findPublicUserByUsername(input.recipientUsername, client);
        recipientUserId = recipient?.user_id;
      }
      if (!recipientUserId) throw new AppError("Recipient was not found.", 404, "CHAT_DM_RECIPIENT_NOT_FOUND");
      if (recipientUserId === actor.id) throw new AppError("You cannot DM yourself.", 409, "CHAT_DM_SELF");
      if (await communityMessagingQueries.isBlockedBetween(actor.id, recipientUserId, client)) {
        throw new AppError("DMs are not available between these users.", 403, "CHAT_DM_BLOCKED");
      }

      const request = await communityMessagingQueries.createDmRequest(
        {
          requesterUserId: actor.id,
          recipientUserId,
          introMessage: input.introMessage,
          metadata: { retention_policy: "private_dm_metadata_only_until_acceptance" }
        },
        client
      );
      await client.query("COMMIT");
      void (async () => {
        const requesterProfile = await profileQueries.findProfileByUserId(actor.id);
        const requesterName = requesterProfile?.display_name || requesterProfile?.username || "A Skillsroom player";
        const notification = await communityQueries.createNotification(
          {
            userId: recipientUserId,
            actorUserId: actor.id,
            title: "DM request",
            body: input.introMessage || `${requesterName} wants to start a private chat with you.`,
            actionUrl: "/notifications",
            notificationType: "chat_dm_request",
            metadata: { dm_request_id: request.id, requester_user_id: actor.id }
          }
        );
        await realtimeEventService.emitNotificationCreated(notification, actor.id);
        await realtimeEventService.emitForUsers(
          {
            userIds: [recipientUserId, actor.id],
            actorUserId: actor.id,
            eventType: "chat.dm.request.created",
            entityType: "chat_dm_request",
            entityId: request.id,
            payload: { request_id: request.id, requester_user_id: actor.id, recipient_user_id: recipientUserId }
          }
        );
      })().catch((error) => {
        logger.warn({ err: error, dmRequestId: request.id }, "DM request notification side effect failed after request creation committed.");
      });
      void recordChatSecurityEvent({
        event: "chat.dm.request.created",
        actor,
        targetUserId: recipientUserId,
        message: "DM request created.",
        metadata: { dm_request_id: request.id }
      });
      return { request: dmRequestView(request) };
    } catch (error) {
      await client.query("ROLLBACK");
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "23505"
      ) {
        throw new AppError("A DM request is already pending between these users.", 409, "CHAT_DM_REQUEST_PENDING");
      }
      throw error;
    } finally {
      client.release();
    }
  },

  listDmRequests: async (actor: AuthenticatedUser) => {
    await ensureActor(actor, dbPool);
    const requests = await communityMessagingQueries.listDmRequestsForUser(actor.id);
    return { requests: requests.map(dmRequestView) };
  },

  respondDmRequest: async (actor: AuthenticatedUser, requestId: string, response: "accepted" | "declined") => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const existing = await communityMessagingQueries.findDmRequestById(requestId, client);
      if (!existing) throw new AppError("DM request was not found.", 404, "CHAT_DM_REQUEST_NOT_FOUND");
      if (existing.recipient_user_id !== actor.id) throw new AppError("Only the recipient can respond to this DM request.", 403, "CHAT_DM_REQUEST_FORBIDDEN");
      const pair = [existing.requester_user_id, existing.recipient_user_id].sort();
      const dmSlug = `dm_${createHash("sha256").update(pair.join(":")).digest("hex").slice(0, 32)}`;
      if (existing.status !== "pending") {
        if (existing.status === response) {
          const channel = response === "accepted"
            ? await communityMessagingQueries.createChannel(
              {
                slug: dmSlug,
                channelType: "dm",
                visibility: "private",
                title: "Private DM",
                description: "One-to-one private channel.",
                createdByUserId: existing.requester_user_id,
                metadata: {
                  retention_policy: "private_dm_messages_visible_to_members_admin_audit_on_report",
                  member_user_ids: pair
                }
              },
              client
            )
            : null;
          let request = existing;
          if (channel) {
            await communityMessagingQueries.upsertMembership({ channelId: channel.id, userId: existing.requester_user_id, metadata: { source: "dm_accept_retry" } }, client);
            await communityMessagingQueries.upsertMembership({ channelId: channel.id, userId: existing.recipient_user_id, metadata: { source: "dm_accept_retry" } }, client);
            request = await communityMessagingQueries.updateDmRequestStatus(
              { requestId, status: "accepted", channelId: channel.id },
              client
            );
          }
          await client.query("COMMIT");
          return { request: dmRequestView(request), channel };
        }
        throw new AppError("This DM request has already been handled.", 409, "CHAT_DM_REQUEST_NOT_PENDING");
      }
      if (await communityMessagingQueries.isBlockedBetween(existing.requester_user_id, existing.recipient_user_id, client)) {
        throw new AppError("DMs are not available between these users.", 403, "CHAT_DM_BLOCKED");
      }

      let channel: ChatChannel | null = null;
      if (response === "accepted") {
        channel = await communityMessagingQueries.createChannel(
          {
            slug: dmSlug,
            channelType: "dm",
            visibility: "private",
            title: "Private DM",
            description: "One-to-one private channel.",
            createdByUserId: existing.requester_user_id,
            metadata: {
              retention_policy: "private_dm_messages_visible_to_members_admin_audit_on_report",
              member_user_ids: pair
            }
          },
          client
        );
        await communityMessagingQueries.upsertMembership({ channelId: channel.id, userId: existing.requester_user_id, metadata: { source: "dm_accept" } }, client);
        await communityMessagingQueries.upsertMembership({ channelId: channel.id, userId: existing.recipient_user_id, metadata: { source: "dm_accept" } }, client);
      }

      const request = await communityMessagingQueries.updateDmRequestStatus(
        { requestId, status: response, channelId: channel?.id ?? null },
        client
      );
      const responseChannel = channel;
      await client.query("COMMIT");
      void (async () => {
        const responderName = dmParticipantLabel(existing, actor.id);
        const notification = await communityQueries.createNotification(
          {
            userId: existing.requester_user_id,
            actorUserId: actor.id,
            title: response === "accepted" ? "DM request accepted" : "DM request declined",
            body: response === "accepted"
              ? `${responderName} accepted your DM request.`
              : `${responderName} declined your DM request.`,
            actionUrl: response === "accepted" && responseChannel?.slug ? `/chat?channel=${encodeURIComponent(responseChannel.slug)}` : "/notifications",
            notificationType: `chat_dm_request_${response}`,
            metadata: { dm_request_id: request.id, channel_id: responseChannel?.id ?? null, channel_slug: responseChannel?.slug ?? null }
          }
        );
        await realtimeEventService.emitNotificationCreated(notification, actor.id);
        await realtimeEventService.emitForUsers(
          {
            userIds: [existing.requester_user_id, existing.recipient_user_id],
            actorUserId: actor.id,
            eventType: `chat.dm.request.${response}`,
            entityType: "chat_dm_request",
            entityId: request.id,
            payload: { request_id: request.id, channel_id: responseChannel?.id ?? null, channel_slug: responseChannel?.slug ?? null }
          }
        );
      })().catch((error) => {
        logger.warn({ err: error, dmRequestId: request.id, response }, "DM request response notification side effect failed after response committed.");
      });
      void recordChatSecurityEvent({
        event: `chat.dm.request.${response}`,
        actor,
        targetUserId: existing.requester_user_id,
        message: "DM request responded to.",
        metadata: { dm_request_id: request.id, channel_id: channel?.id ?? null }
      });
      return { request: dmRequestView(request), channel };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  blockUser: async (actor: AuthenticatedUser, input: { userId?: string; username?: string; reason?: string }) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      let blockedUserId = input.userId;
      if (!blockedUserId && input.username) {
        const user = await communityMessagingQueries.findPublicUserByUsername(input.username, client);
        blockedUserId = user?.user_id;
      }
      if (!blockedUserId) throw new AppError("User was not found.", 404, "CHAT_BLOCK_TARGET_NOT_FOUND");
      if (blockedUserId === actor.id) throw new AppError("You cannot block yourself.", 409, "CHAT_BLOCK_SELF");
      const block = await communityMessagingQueries.blockUser(
        { blockerUserId: actor.id, blockedUserId, reason: input.reason, metadata: { source: "chat" } },
        client
      );
      await realtimeEventService.emitForUsers(
        {
          userIds: [actor.id],
          actorUserId: actor.id,
          eventType: "chat.user.blocked",
          entityType: "chat_user_block",
          entityId: `${actor.id}:${blockedUserId}`,
          payload: { blocked_user_id: blockedUserId }
        },
        client
      );
      await client.query("COMMIT");
      await securityEventService.record({
        event: "chat.user.blocked",
        actor,
        targetUserId: blockedUserId,
        message: "Chat user blocked.",
        metadata: { reason: input.reason ?? null }
      });
      return { block: userBlockView(block) };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  blockedUsers: async (actor: AuthenticatedUser) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const blocks = await communityMessagingQueries.listBlocksForUser(actor.id, client);
      return { blocks: blocks.map(userBlockView) };
    } finally {
      client.release();
    }
  },

  unblockUser: async (actor: AuthenticatedUser, blockedUserId: string) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const removed = await communityMessagingQueries.unblockUser(
        { blockerUserId: actor.id, blockedUserId },
        client
      );
      if (!removed) throw new AppError("Blocked user record was not found.", 404, "CHAT_BLOCK_NOT_FOUND");
      await realtimeEventService.emitForUsers(
        {
          userIds: [actor.id],
          actorUserId: actor.id,
          eventType: "chat.user.unblocked",
          entityType: "chat_user_block",
          entityId: `${actor.id}:${blockedUserId}`,
          payload: { blocked_user_id: blockedUserId }
        },
        client
      );
      await client.query("COMMIT");
      return { blocked_user_id: blockedUserId };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  reportUser: async (actor: AuthenticatedUser, input: { userId?: string; username?: string; reason: string }) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      let targetUserId = input.userId;
      if (!targetUserId && input.username) {
        const user = await communityMessagingQueries.findPublicUserByUsername(input.username, client);
        targetUserId = user?.user_id;
      }
      if (!targetUserId) throw new AppError("User was not found.", 404, "CHAT_REPORT_TARGET_NOT_FOUND");
      if (targetUserId === actor.id) throw new AppError("You cannot report yourself.", 409, "CHAT_REPORT_SELF");
      const flag = await riskQueries.createRiskFlag(
        {
          userId: targetUserId,
          flagType: "chat_user_report",
          severity: "medium",
          summary: `User reported from chat: ${input.reason}`,
          createdByUserId: actor.id,
          metadata: { source: "chat_user_report" }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.chat_abuse.changed",
          entityType: "risk_flag",
          entityId: flag.id,
          actorUserId: actor.id,
          payload: { risk_flag_id: flag.id, target_user_id: targetUserId }
        },
        client
      );
      await client.query("COMMIT");
      await securityEventService.record({
        event: "chat.user.reported",
        actor,
        targetUserId,
        message: "Chat user reported.",
        metadata: { risk_flag_id: flag.id }
      });
      return { flag };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  adminDmAbuse: async (actor: AuthenticatedUser) => {
    if (!isOperator(actor)) throw new AppError("Operator access is required.", 403, "FORBIDDEN");
    const [requests, blocks] = await Promise.all([
      communityMessagingQueries.listDmRequestsForAdmin(),
      communityMessagingQueries.listBlocksForAdmin()
    ]);
    return {
      requests: requests.map(dmRequestView),
      blocks: blocks.map(userBlockView),
      retention_policy: {
        dm_creation: "one_to_one_private_channels_only_after_recipient_acceptance",
        message_access: "members_only_unless_reported_or_operator_abuse_review",
        abuse_records: "risk_flags_blocks_dm_requests_and_security_events_are retained for investigation"
      }
    };
  },

  reportMessage: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    messageId: string,
    input: { reason: string }
  ) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      if (!message || message.channel_id !== channel.id) {
        throw new AppError("Chat message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      }
      if (message.sender_user_id === actor.id) {
        throw new AppError("You cannot report your own chat message.", 409, "CHAT_REPORT_SELF");
      }

      const event = await communityMessagingQueries.createModerationEvent(
        {
          channelId: channel.id,
          messageId: message.id,
          targetUserId: message.sender_user_id,
          actorUserId: actor.id,
          eventType: "message_reported",
          reason: input.reason,
          metadata: { source: "user_report" }
        },
        client
      );

      let riskFlagId: string | null = null;
      if (message.sender_user_id) {
        const flag = await riskQueries.createRiskFlag(
          {
            userId: message.sender_user_id,
            flagType: "chat_message_report",
            severity: "medium",
            summary: `Chat message reported: ${input.reason}`,
            createdByUserId: actor.id,
            metadata: { chat_channel_id: channel.id, chat_message_id: message.id, chat_moderation_event_id: event.id }
          },
          client
        );
        riskFlagId = flag.id;
      }

      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.chat_moderation.changed",
          entityType: "chat_moderation_event",
          entityId: event.id,
          actorUserId: actor.id,
          payload: {
            channel_id: channel.id,
            channel_slug: channel.slug,
            message_id: message.id,
            target_user_id: message.sender_user_id,
            risk_flag_id: riskFlagId
          }
        },
        client
      );
      await client.query("COMMIT");
      await securityEventService.record({
        event: "chat.message.reported",
        actor,
        targetUserId: message.sender_user_id ?? undefined,
        message: "Chat message reported.",
        metadata: { channel_id: channel.id, message_id: message.id, chat_moderation_event_id: event.id, risk_flag_id: riskFlagId }
      });
      return { event };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  listModerationQueue: async (actor: AuthenticatedUser) => {
    if (!isOperator(actor)) throw new AppError("Operator access is required.", 403, "FORBIDDEN");
    return { events: await communityMessagingQueries.listModerationQueue() };
  },

  messageEditHistory: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string) => {
    if (!isOperator(actor)) throw new AppError("Operator access is required.", 403, "FORBIDDEN");
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      if (!message || message.channel_id !== channel.id) {
        throw new AppError("Chat message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      }
      return {
        message: (await messageViews([message], client, actor.id))[0]!,
        edits: await communityMessagingQueries.listMessageEdits(message.id, client)
      };
    } finally {
      client.release();
    }
  },

  hideMessage: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string, reason: string) => {
    if (!isModerator(actor)) throw new AppError("Moderator access is required.", 403, "FORBIDDEN");
    return communityMessagingService.moderateMessage(actor, channelIdOrSlug, messageId, "hidden", reason);
  },

  deleteMessage: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string, reason?: string) => {
    return communityMessagingService.moderateMessage(actor, channelIdOrSlug, messageId, "deleted", reason);
  },

  muteMember: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    input: { userId: string; durationMinutes: number; reason: string }
  ) => {
    if (!isModerator(actor)) throw new AppError("Moderator access is required.", 403, "FORBIDDEN");
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const target = await appUserQueries.findById(input.userId, client);
      if (!target) throw new AppError("Target user was not found.", 404, "TARGET_USER_NOT_FOUND");
      const mutedUntil = new Date(Date.now() + Math.min(Math.max(input.durationMinutes, 5), 7 * 24 * 60) * 60_000);
      const membership = await communityMessagingQueries.muteMember(
        {
          channelId: channel.id,
          userId: input.userId,
          mutedUntil,
          metadata: { muted_by_user_id: actor.id, reason: input.reason }
        },
        client
      );
      const event = await communityMessagingQueries.createModerationEvent(
        {
          channelId: channel.id,
          targetUserId: input.userId,
          actorUserId: actor.id,
          eventType: "member_muted",
          reason: input.reason,
          metadata: { muted_until: mutedUntil.toISOString(), duration_minutes: input.durationMinutes }
        },
        client
      );
      await realtimeEventService.emitForUsers(
        {
          userIds: [input.userId],
          actorUserId: actor.id,
          eventType: "chat.member.muted",
          entityType: "chat_membership",
          entityId: membership.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, muted_until: mutedUntil.toISOString() }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.chat_moderation.changed",
          entityType: "chat_moderation_event",
          entityId: event.id,
          actorUserId: actor.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, target_user_id: input.userId }
        },
        client
      );
      await client.query("COMMIT");
      await securityEventService.record({
        event: "chat.member.muted",
        actor,
        targetUserId: input.userId,
        message: "Chat member muted.",
        metadata: { channel_id: channel.id, muted_until: mutedUntil.toISOString(), chat_moderation_event_id: event.id }
      });
      return { membership, event };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  moderateMessage: async (
    actor: AuthenticatedUser,
    channelIdOrSlug: string,
    messageId: string,
    status: "hidden" | "deleted",
    reason?: string
  ) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const existing = await communityMessagingQueries.findMessageById(messageId, client);
      if (!existing || existing.channel_id !== channel.id) {
        throw new AppError("Chat message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      }
      if (existing.status === "deleted") {
        throw new AppError("This message has already been deleted.", 409, "CHAT_MESSAGE_ALREADY_DELETED");
      }
      const ownMessage = existing.message_kind === "user" && existing.sender_user_id === actor.id;
      if (status === "hidden" && !isModerator(actor)) {
        throw new AppError("Moderator access is required.", 403, "FORBIDDEN");
      }
      if (status === "deleted" && !ownMessage && !isModerator(actor)) {
        throw new AppError("You can only delete your own messages.", 403, "CHAT_DELETE_NOT_ALLOWED");
      }
      if (status === "deleted" && existing.message_kind === "system" && !isModerator(actor)) {
        throw new AppError("System messages can only be removed by moderators.", 403, "CHAT_DELETE_NOT_ALLOWED");
      }
      const message = await communityMessagingQueries.updateMessageStatus(
        { messageId, status, actorUserId: actor.id },
        client
      );
      const event = await communityMessagingQueries.createModerationEvent(
        {
          channelId: channel.id,
          messageId: message.id,
          targetUserId: existing.sender_user_id,
          actorUserId: actor.id,
          eventType: status === "hidden" ? "message_hidden" : "message_deleted",
          reason: reason || (ownMessage ? "Deleted by message author." : "Deleted by moderator."),
          metadata: { previous_status: existing.status, action_source: ownMessage ? "author" : "moderator", edit_count: existing.edit_count }
        },
        client
      );
      if (status === "deleted") {
        await communityMessagingQueries.unpinMessageForDeletion(
          { channelId: channel.id, messageId: message.id, actorUserId: actor.id },
          client
        );
        await communityMessagingQueries.refreshChannelLastMessage(channel.id, client);
      }
      const hydrated = await communityMessagingQueries.findMessageById(message.id, client);
      const publicMessage = (await messageViews([hydrated ?? message], client, actor.id))[0]!;
      const pinnedMessages = await communityMessagingQueries.listPinnedMessages(channel.id, client);
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers(
        {
          userIds: recipientIds,
          actorUserId: actor.id,
          eventType: `chat.message.${status}`,
          entityType: "chat_message",
          entityId: message.id,
          payload: {
            channel_id: channel.id,
            channel_slug: channel.slug,
            message_id: message.id,
            status,
            message: publicMessage,
            pinned_messages: pinnedMessages.map(pinnedMessageView)
          }
        },
        client
      );
      await realtimeEventService.emitForOperators(
        {
          eventType: "admin.queue.chat_moderation.changed",
          entityType: "chat_moderation_event",
          entityId: event.id,
          actorUserId: actor.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, message_id: message.id, status }
        },
        client
      );
      await client.query("COMMIT");
      await securityEventService.record({
        event: `chat.message.${status}`,
        actor,
        targetUserId: existing.sender_user_id ?? undefined,
        message: `Chat message ${status}.`,
        metadata: { channel_id: channel.id, message_id: message.id, chat_moderation_event_id: event.id }
      });
      return { message: publicMessage, event, pinned_messages: pinnedMessages.map(pinnedMessageView) };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  thread: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const target = await communityMessagingQueries.findMessageById(messageId, client);
      if (!target || target.channel_id !== channel.id) throw new AppError("Thread was not found.", 404, "CHAT_THREAD_NOT_FOUND");
      const rootId = target.thread_root_message_id ?? target.id;
      const messages = await communityMessagingQueries.listThreadMessages(channel.id, rootId, actor.id, client);
      return { channel, root_message_id: rootId, messages: await messageViews(messages, client, actor.id) };
    } finally {
      client.release();
    }
  },

  forwardMessage: async (actor: AuthenticatedUser, sourceChannelIdOrSlug: string, messageId: string, destinationChannelIdOrSlug: string) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel: sourceChannel } = await requireChannelAccess(sourceChannelIdOrSlug, actor, client);
      const { channel: destinationChannel, muted } = await requireChannelAccess(destinationChannelIdOrSlug, actor, client);
      if (muted) throw new AppError("You are muted in the destination channel.", 403, "CHAT_MEMBER_MUTED");
      await enforceChannelSendControls(destinationChannel, actor, client);
      const source = await communityMessagingQueries.findMessageById(messageId, client);
      if (!source || source.channel_id !== sourceChannel.id || source.status !== "visible") {
        throw new AppError("Message cannot be forwarded.", 404, "CHAT_FORWARD_SOURCE_NOT_FOUND");
      }
      const body = source.body || "Forwarded message";
      const forwarded = await communityMessagingQueries.createMessage({
        channelId: destinationChannel.id,
        senderUserId: actor.id,
        body,
        bodyHash: hashBody(`forward:${source.id}:${body}`),
        forwardedFromMessageId: source.id,
        forwardedFromChannelId: sourceChannel.id,
        linkPreview: source.link_preview,
        metadata: {
          source: "forward",
          forwarded_sender_label: safeSenderLabel(source),
          forwarded_channel_title: sourceChannel.title,
          forwarded_channel_slug: sourceChannel.slug
        }
      }, client);
      await communityMessagingQueries.updateChannelLastMessage({ channelId: destinationChannel.id, messageId: forwarded.id, messageCreatedAt: forwarded.created_at }, client);
      const hydrated = await communityMessagingQueries.findMessageById(forwarded.id, client);
      const publicMessage = (await messageViews([hydrated ?? forwarded], client, actor.id))[0]!;
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(destinationChannel.id, client);
      await realtimeEventService.emitForUsers({
        userIds: recipientIds,
        actorUserId: actor.id,
        eventType: "chat.message.created",
        entityType: "chat_message",
        entityId: forwarded.id,
        payload: { channel_id: destinationChannel.id, channel_slug: destinationChannel.slug, message: publicMessage }
      }, client);
      await client.query("COMMIT");
      return { channel: destinationChannel, message: publicMessage };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  toggleBookmark: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      if (!message || message.channel_id !== channel.id) throw new AppError("Message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      const result = await communityMessagingQueries.toggleBookmark({ userId: actor.id, messageId, channelId: channel.id }, client);
      await client.query("COMMIT");
      return { message_id: messageId, bookmarked: result.bookmarked };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  listBookmarks: async (actor: AuthenticatedUser) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const allowedChannels = new Set((await communityMessagingQueries.listChannelsForUser(actor.id, client)).map((channel) => channel.slug));
      const bookmarks = await communityMessagingQueries.listBookmarks(actor.id, 100, client);
      const visible = bookmarks.filter((bookmark) => allowedChannels.has(bookmark.channel_slug));
      const items = [];
      for (const bookmark of visible) {
        const message = await communityMessagingQueries.findMessageById(bookmark.message_id, client);
        if (!message) continue;
        items.push({ ...bookmark, message: (await messageViews([message], client, actor.id))[0]! });
      }
      return { bookmarks: items };
    } finally {
      client.release();
    }
  },

  reactionDetails: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      if (!message || message.channel_id !== channel.id) throw new AppError("Message was not found.", 404, "CHAT_MESSAGE_NOT_FOUND");
      const reactions = await communityMessagingQueries.listReactionMembers(messageId, client);
      return { reactions: reactions.map((reaction) => ({ ...reaction, label: reaction.display_name || reaction.username || "Skillsroom player" })) };
    } finally {
      client.release();
    }
  },

  mentionUsers: async (actor: AuthenticatedUser, query: string) => {
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      return { users: await communityMessagingQueries.searchMentionUsers(query.trim(), 12, client) };
    } finally {
      client.release();
    }
  },

  createPoll: async (actor: AuthenticatedUser, channelIdOrSlug: string, input: { question: string; options: string[]; allowMultiple: boolean; closesAt?: string | null }) => {
    const question = sanitizeMessageBody(input.question);
    const options = [...new Set(input.options.map(sanitizeMessageBody).filter(Boolean))];
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel, muted } = await requireChannelAccess(channelIdOrSlug, actor, client);
      if (muted) throw new AppError("You are muted in this channel.", 403, "CHAT_MEMBER_MUTED");
      await enforceChannelSendControls(channel, actor, client);
      const message = await communityMessagingQueries.createMessage({
        channelId: channel.id,
        senderUserId: actor.id,
        body: question,
        bodyHash: hashBody(`poll:${question}:${options.join("|")}`),
        metadata: { source: "poll" }
      }, client);
      await communityMessagingQueries.createPoll({
        channelId: channel.id,
        messageId: message.id,
        creatorUserId: actor.id,
        question,
        options,
        allowMultiple: input.allowMultiple,
        closesAt: input.closesAt ? new Date(input.closesAt) : null
      }, client);
      await communityMessagingQueries.updateChannelLastMessage({ channelId: channel.id, messageId: message.id, messageCreatedAt: message.created_at }, client);
      const hydrated = await communityMessagingQueries.findMessageById(message.id, client);
      const publicMessage = (await messageViews([hydrated ?? message], client, actor.id))[0]!;
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers({ userIds: recipientIds, actorUserId: actor.id, eventType: "chat.message.created", entityType: "chat_message", entityId: message.id, payload: { channel_id: channel.id, channel_slug: channel.slug, message: publicMessage } }, client);
      await client.query("COMMIT");
      return { channel, message: publicMessage };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  votePoll: async (actor: AuthenticatedUser, channelIdOrSlug: string, messageId: string, optionIds: string[]) => {
    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const message = await communityMessagingQueries.findMessageById(messageId, client);
      const poll = await communityMessagingQueries.findPollByMessageId(messageId, client);
      if (!message || message.channel_id !== channel.id || !poll || poll.status !== "open") throw new AppError("Poll is not open.", 409, "CHAT_POLL_CLOSED");
      if (poll.closes_at && Date.parse(poll.closes_at) <= Date.now()) throw new AppError("Poll has closed.", 409, "CHAT_POLL_CLOSED");
      await communityMessagingQueries.votePoll({ pollId: poll.id, optionIds, userId: actor.id, allowMultiple: poll.allow_multiple }, client);
      const hydrated = await communityMessagingQueries.findMessageById(messageId, client);
      const publicMessage = (await messageViews([hydrated ?? message], client, actor.id))[0]!;
      const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, client);
      await realtimeEventService.emitForUsers({ userIds: recipientIds, actorUserId: actor.id, eventType: "chat.poll.updated", entityType: "chat_poll", entityId: poll.id, payload: { channel_id: channel.id, channel_slug: channel.slug, message: publicMessage } }, client);
      await client.query("COMMIT");
      return { message: publicMessage };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  scheduleAnnouncement: async (actor: AuthenticatedUser, channelIdOrSlug: string, input: { body: string; scheduledFor: string }) => {
    if (!["admin", "owner"].includes(actor.role)) throw new AppError("Admin access is required to schedule announcements.", 403, "FORBIDDEN");
    const body = sanitizeMessageBody(input.body);
    const scheduledFor = new Date(input.scheduledFor);
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const announcement = await communityMessagingQueries.createScheduledAnnouncement({ channelId: channel.id, creatorUserId: actor.id, body, scheduledFor, metadata: { source: "admin_chat" } }, client);
      return { announcement };
    } finally {
      client.release();
    }
  },

  scheduledAnnouncements: async (actor: AuthenticatedUser, channelIdOrSlug: string) => {
    if (!["admin", "owner"].includes(actor.role)) throw new AppError("Admin access is required.", 403, "FORBIDDEN");
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      return { announcements: await communityMessagingQueries.listScheduledAnnouncements(channel.id, client) };
    } finally {
      client.release();
    }
  },

  cancelScheduledAnnouncement: async (actor: AuthenticatedUser, channelIdOrSlug: string, announcementId: string) => {
    if (!["admin", "owner"].includes(actor.role)) throw new AppError("Admin access is required.", 403, "FORBIDDEN");
    const client = await dbPool.connect();
    try {
      await ensureActor(actor, client);
      const { channel } = await requireChannelAccess(channelIdOrSlug, actor, client);
      const announcement = await communityMessagingQueries.cancelScheduledAnnouncement(announcementId, channel.id, client);
      if (!announcement) throw new AppError("Scheduled announcement was not found.", 404, "CHAT_SCHEDULE_NOT_FOUND");
      return { announcement };
    } finally {
      client.release();
    }
  },

  recordModerationSeed: async (actor: AuthenticatedUser, message: string) =>
    securityEventService.record({
      event: "chat.messaging_foundation.checked",
      actor,
      message,
      metadata: { batch: "messaging_foundation" }
    })
};

export async function processDueChatAnnouncements(limit = 10) {
  const client = await dbPool.connect();
  const published: string[] = [];
  try {
    await client.query("BEGIN");
    const due = await communityMessagingQueries.claimDueScheduledAnnouncements(limit, client);
    await client.query("COMMIT");
    for (const announcement of due) {
      const publishClient = await dbPool.connect();
      try {
        await publishClient.query("BEGIN");
        const channel = await communityMessagingQueries.findChannelById(announcement.channel_id, publishClient);
        if (!channel || channel.status !== "active") throw new Error("Destination channel is unavailable.");
        const message = await communityMessagingQueries.createMessage({
          channelId: channel.id,
          senderUserId: null,
          messageKind: "system",
          body: announcement.body,
          bodyHash: hashBody(`scheduled:${announcement.id}:${announcement.body}`),
          linkPreview: firstSafeLinkPreview(announcement.body),
          metadata: { source: "scheduled_announcement", scheduled_announcement_id: announcement.id, system_type: "announcement" }
        }, publishClient);
        await communityMessagingQueries.updateChannelLastMessage({ channelId: channel.id, messageId: message.id, messageCreatedAt: message.created_at }, publishClient);
        await communityMessagingQueries.completeScheduledAnnouncement(announcement.id, message.id, publishClient);
        const hydrated = await communityMessagingQueries.findMessageById(message.id, publishClient);
        const publicMessage = messageView(hydrated ?? message);
        const recipientIds = await communityMessagingQueries.listChannelMemberUserIds(channel.id, publishClient);
        await realtimeEventService.emitForUsers({
          userIds: recipientIds,
          actorUserId: announcement.created_by_user_id ?? undefined,
          eventType: "chat.system_message.created",
          entityType: "chat_message",
          entityId: message.id,
          payload: { channel_id: channel.id, channel_slug: channel.slug, message: publicMessage }
        }, publishClient);
        await publishClient.query("COMMIT");
        published.push(announcement.id);
      } catch (error) {
        await publishClient.query("ROLLBACK");
        await communityMessagingQueries.failScheduledAnnouncement(announcement.id, error instanceof Error ? error.message : "Scheduled publish failed.");
      } finally {
        publishClient.release();
      }
    }
    return published;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
