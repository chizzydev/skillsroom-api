import { communityQueries, type CommunityTournamentHighlightCard } from "../db/queries/communityQueries.js";
import { matchRoomQueries, type MatchRoomListRow } from "../db/queries/matchRoomQueries.js";
import { tournamentQueries } from "../db/queries/tournamentQueries.js";
import { walletQueries } from "../db/queries/walletQueries.js";
import type { AuthenticatedUser } from "../types/auth.js";
import type { MatchRoomStatus } from "../types/domain.js";

const PUBLIC_CACHE_TTL_MS = 60_000;

type PlayerHomePublicSummary = {
  active_tournament_preview_count: number;
  community_highlights_preview: CommunityTournamentHighlightCard[];
};

type PlayerHomeSummary = PlayerHomePublicSummary & {
  room_status_counts: Partial<Record<MatchRoomStatus, number>>;
  active_room_previews: MatchRoomListRow[];
  unread_notification_count: number;
  wallet_mini_balance: {
    currency: string;
    available_balance_minor: number;
    locked_balance_minor: number;
    winnings_balance_minor: number;
    status: "active" | "frozen" | "closed" | null;
  };
};

let publicCache: { expiresAt: number; value: PlayerHomePublicSummary } | null = null;

async function publicSummary(): Promise<PlayerHomePublicSummary> {
  const now = Date.now();
  if (publicCache && publicCache.expiresAt > now) return publicCache.value;

  const [activeTournamentPreviewCount, communityHighlightsPreview] = await Promise.all([
    tournamentQueries.countActivePublicPreviews(),
    communityQueries.listPublicTournamentHighlights(3)
  ]);
  const value = {
    active_tournament_preview_count: activeTournamentPreviewCount,
    community_highlights_preview: communityHighlightsPreview
  };
  publicCache = { expiresAt: now + PUBLIC_CACHE_TTL_MS, value };
  return value;
}

export const playerHomeService = {
  summary: async (actor: AuthenticatedUser): Promise<PlayerHomeSummary> => {
    const [publicPart, roomStatusCounts, activeRoomPreviews, unreadNotificationCount, walletAccount] = await Promise.all([
      publicSummary(),
      matchRoomQueries.homeStatusCounts(actor.id),
      matchRoomQueries.listHomePreviews(actor.id, 5),
      communityQueries.countNotifications(actor.id, "unread"),
      walletQueries.findAccount(actor.id, "NGN")
    ]);

    return {
      ...publicPart,
      room_status_counts: roomStatusCounts,
      active_room_previews: activeRoomPreviews,
      unread_notification_count: unreadNotificationCount,
      wallet_mini_balance: {
        currency: walletAccount?.currency ?? "NGN",
        available_balance_minor: walletAccount?.available_balance_minor ?? 0,
        locked_balance_minor: walletAccount?.locked_balance_minor ?? 0,
        winnings_balance_minor: walletAccount?.winnings_balance_minor ?? 0,
        status: walletAccount?.status ?? null
      }
    };
  }
};
