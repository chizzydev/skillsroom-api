import { Router } from "express";
import { evidenceAuditController } from "../controllers/evidenceAuditController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validateRequest.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { evidenceAccessAuditSchema, evidenceAuditQuerySchema } from "../validators/evidenceAuditValidator.js";

export const evidenceAuditRouter = Router();

evidenceAuditRouter.post(
  "/access-events",
  requireAuth,
  validateRequest({ body: evidenceAccessAuditSchema }),
  asyncHandler(evidenceAuditController.recordAccess)
);

evidenceAuditRouter.get(
  "/access-events",
  requireAuth,
  requireRole("support"),
  validateRequest({ query: evidenceAuditQuerySchema }),
  asyncHandler(evidenceAuditController.listAccessEvents)
);
