import { Router } from "express";
import { playerController } from "../controllers/playerController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const playerRouter = Router();

playerRouter.get("/home-summary", requireAuth, asyncHandler(playerController.homeSummary));
playerRouter.get("/engagement", requireAuth, asyncHandler(playerController.engagement));
