import type { Express } from "express";
import { adminFundingRouter } from "./adminFunding.js";
import { adminResultsRouter } from "./adminResults.js";
import { adminRiskRouter } from "./adminRisk.js";
import { adminSettlementsRouter } from "./adminSettlements.js";
import { adminTeamRouter } from "./adminTeam.js";
import { authRouter } from "./auth.js";
import { communityRouter } from "./community.js";
import { evidenceAuditRouter } from "./evidenceAudit.js";
import { gamesRouter } from "./games.js";
import { healthRouter } from "./health.js";
import { matchRoomsRouter } from "./matchRooms.js";
import { profilesRouter } from "./profiles.js";
import { tournamentsRouter } from "./tournaments.js";

export function registerRoutes(app: Express) {
  app.use("/health", healthRouter);
  app.use("/auth", authRouter);
  app.use("/community", communityRouter);
  app.use("/evidence", evidenceAuditRouter);
  app.use("/games", gamesRouter);
  app.use("/match-rooms", matchRoomsRouter);
  app.use("/profiles", profilesRouter);
  app.use("/tournaments", tournamentsRouter);
  app.use("/admin/funding", adminFundingRouter);
  app.use("/admin/results", adminResultsRouter);
  app.use("/admin/settlements", adminSettlementsRouter);
  app.use("/admin/team", adminTeamRouter);
  app.use("/admin/risk", adminRiskRouter);
}
