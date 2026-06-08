import { z } from "zod";

export const reserveSettlementSchema = z.object({
  match_room_id: z.string().uuid(),
  notes: z.string().trim().min(2).max(500).optional()
});

export const completePayoutSchema = z.object({
  payout_reference: z.string().trim().min(3).max(160)
});

export const reserveRefundsSchema = z.object({
  match_room_id: z.string().uuid(),
  reason: z.string().trim().min(3).max(500)
});

export const completeRefundSchema = z.object({
  refund_reference: z.string().trim().min(3).max(160)
});

export const payoutParamsSchema = z.object({
  id: z.string().uuid()
});

export const refundParamsSchema = z.object({
  id: z.string().uuid()
});

export const settlementQueueQuerySchema = z.object({
  status: z.enum(["reserved", "payout_pending", "completed", "cancelled"]).optional()
});

export const payoutQueueQuerySchema = z.object({
  status: z.enum(["queued", "completed", "failed", "cancelled"]).optional()
});

export const refundQueueQuerySchema = z.object({
  status: z.enum(["queued", "completed", "failed", "cancelled"]).optional()
});
