import { Router } from "express";
import { settlementController } from "../controllers/settlementController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireAdminStepUp } from "../middleware/requireAdminStepUp.js";
import { requireRole } from "../middleware/requireRole.js";
import { validateRequest } from "../middleware/validateRequest.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  completePayoutSchema,
  completeRefundSchema,
  payoutParamsSchema,
  payoutQueueQuerySchema,
  refundParamsSchema,
  refundQueueQuerySchema,
  reserveRefundsSchema,
  reserveSettlementSchema,
  settlementQueueQuerySchema,
  updatePayoutInstructionsSchema,
  updateRefundInstructionsSchema
} from "../validators/settlementValidator.js";

export const adminSettlementsRouter = Router();

adminSettlementsRouter.get(
  "/settlements",
  requireAuth,
  requireRole("admin"),
  validateRequest({ query: settlementQueueQuerySchema }),
  asyncHandler(settlementController.settlements)
);

adminSettlementsRouter.post(
  "/settlements",
  requireAuth,
  requireRole("admin"),
  requireAdminStepUp,
  validateRequest({ body: reserveSettlementSchema }),
  asyncHandler(settlementController.reserveSettlement)
);

adminSettlementsRouter.get(
  "/payouts",
  requireAuth,
  requireRole("admin"),
  validateRequest({ query: payoutQueueQuerySchema }),
  asyncHandler(settlementController.payouts)
);

adminSettlementsRouter.post(
  "/payouts/:id/instructions",
  requireAuth,
  requireRole("admin"),
  requireAdminStepUp,
  validateRequest({ params: payoutParamsSchema, body: updatePayoutInstructionsSchema }),
  asyncHandler(settlementController.updatePayoutInstructions)
);

adminSettlementsRouter.post(
  "/payouts/:id/complete",
  requireAuth,
  requireRole("admin"),
  requireAdminStepUp,
  validateRequest({ params: payoutParamsSchema, body: completePayoutSchema }),
  asyncHandler(settlementController.completePayout)
);

adminSettlementsRouter.get(
  "/refunds",
  requireAuth,
  requireRole("admin"),
  validateRequest({ query: refundQueueQuerySchema }),
  asyncHandler(settlementController.refunds)
);

adminSettlementsRouter.post(
  "/refunds",
  requireAuth,
  requireRole("admin"),
  requireAdminStepUp,
  validateRequest({ body: reserveRefundsSchema }),
  asyncHandler(settlementController.reserveRefunds)
);

adminSettlementsRouter.post(
  "/refunds/:id/instructions",
  requireAuth,
  requireRole("admin"),
  requireAdminStepUp,
  validateRequest({ params: refundParamsSchema, body: updateRefundInstructionsSchema }),
  asyncHandler(settlementController.updateRefundInstructions)
);

adminSettlementsRouter.post(
  "/refunds/:id/complete",
  requireAuth,
  requireRole("admin"),
  requireAdminStepUp,
  validateRequest({ params: refundParamsSchema, body: completeRefundSchema }),
  asyncHandler(settlementController.completeRefund)
);
