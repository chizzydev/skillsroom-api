import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminAnalyticsRouter } from "./analytics.js";
import { errorHandler } from "../middleware/errorHandler.js";
import { authAdapter } from "../services/authAdapter.js";
import { analyticsService } from "../services/analyticsService.js";

vi.mock("../services/authAdapter.js", () => ({
  authAdapter: {
    verifyAccessToken: vi.fn()
  }
}));

vi.mock("../services/analyticsService.js", () => ({
  analyticsService: {
    adminSummary: vi.fn()
  }
}));

function testApp() {
  const app = express();
  app.use(express.json());
  app.use("/admin/analytics", adminAnalyticsRouter);
  app.use(errorHandler);
  return app;
}

function user(role: "player" | "support" | "moderator" | "admin" | "owner") {
  return {
    id: `${role}-1`,
    email: `${role}@example.com`,
    role,
    status: "active"
  };
}

describe("admin analytics routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires authentication for the admin summary", async () => {
    const response = await request(testApp()).get("/admin/analytics/summary");

    expect(response.status).toBe(401);
    expect(response.body.error?.code).toBe("AUTH_REQUIRED");
    expect(analyticsService.adminSummary).not.toHaveBeenCalled();
  });

  it("blocks non-admin roles from the admin summary", async () => {
    vi.mocked(authAdapter.verifyAccessToken).mockResolvedValue(user("support") as never);

    const response = await request(testApp())
      .get("/admin/analytics/summary")
      .set("Authorization", "Bearer support-token");

    expect(response.status).toBe(403);
    expect(response.body.error?.code).toBe("FORBIDDEN");
    expect(analyticsService.adminSummary).not.toHaveBeenCalled();
  });

  it("allows admins to request a bounded summary", async () => {
    vi.mocked(authAdapter.verifyAccessToken).mockResolvedValue(user("admin") as never);
    vi.mocked(analyticsService.adminSummary).mockResolvedValue({
      settings: {
        production_activity_starts_at: "2026-07-29T00:00:00.000Z",
        production_revenue_starts_at: "2026-07-29T00:00:00.000Z",
        note: "Production reporting starts after launch.",
        updated_at: "2026-07-29T00:00:00.000Z"
      },
      kpis: { active_users: 0, sessions: 0, events: 0, room_creators: 0, wallet_topup_players: 0 },
      revenue: [],
      revenue_depth: [],
      funnel: {
        room_created: 0,
        challenge_created: 0,
        challenge_accepted: 0,
        room_joined: 0,
        funding_submitted: 0,
        funding_approved: 0,
        room_active: 0,
        result_submitted: 0,
        result_disputed: 0,
        result_admin_approved: 0,
        settlement_reserved: 0,
        settlement_completed: 0,
        tournament_created: 0,
        tournament_published: 0,
        tournament_entries: 0,
        tournament_check_ins: 0,
        tournament_completed: 0
      },
      funnel_depth: {
        room_entry: { rooms_created: 0, possible_player_slots: 0, joined_players: 0, funded_players: 0, active_rooms: 0, completed_rooms: 0 },
        challenge_acceptance: { challenges_created: 0, challenges_open: 0, challenges_accepted: 0, challenges_expired: 0, challenges_cancelled: 0 },
        tournament_progress: {
          tournaments_created: 0,
          tournaments_published: 0,
          tournaments_registration_open: 0,
          tournament_entries: 0,
          tournament_checked_in_entries: 0,
          tournament_active_entries: 0,
          tournament_matches_created: 0,
          tournament_matches_completed: 0,
          tournaments_completed: 0
        }
      },
      daily: [],
      top_events: [],
      recent_events: [],
      excluded_users: [],
      quality: {
        excluded_users_count: 0,
        explicitly_excluded_events: 0,
        pre_cutover_events: 0,
        pre_cutover_approved_player_funds_minor: 0
      }
    });

    const response = await request(testApp())
      .get("/admin/analytics/summary?days=14")
      .set("Authorization", "Bearer admin-token");

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(analyticsService.adminSummary).toHaveBeenCalledWith(14);
  });
});
