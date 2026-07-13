import type { Request, Response } from "express";
import { playerHomeService } from "../services/playerHomeService.js";
import { AppError } from "../utils/AppError.js";
import { ok } from "../utils/apiResponse.js";

function requireUser(req: Request) {
  if (!req.authUser) {
    throw new AppError("Authentication is required.", 401, "AUTH_REQUIRED");
  }

  return req.authUser;
}

export const playerController = {
  homeSummary: async (req: Request, res: Response) => {
    res.json(ok(await playerHomeService.summary(requireUser(req))));
  }
};
