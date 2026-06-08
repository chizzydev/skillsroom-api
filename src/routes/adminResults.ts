import { Router } from "express";
import { resultController } from "../controllers/resultController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireAdminStepUp } from "../middleware/requireAdminStepUp.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validateRequest.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  listResultClaimsQuerySchema,
  resultClaimParamsSchema,
  reviewResultClaimSchema
} from "../validators/resultValidator.js";

export const adminResultsRouter = Router();

adminResultsRouter.get(
  "/claims",
  requireAuth,
  requireRole("moderator"),
  validateRequest({ query: listResultClaimsQuerySchema }),
  asyncHandler(resultController.queue)
);

adminResultsRouter.post(
  "/claims/:id/review",
  requireAuth,
  requireRole("moderator"),
  requireAdminStepUp,
  validateRequest({ params: resultClaimParamsSchema, body: reviewResultClaimSchema }),
  asyncHandler(resultController.review)
);
