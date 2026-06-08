import { z } from "zod";
import { appEvidenceUriSchema } from "./evidenceUri.js";

const proofUriSchema = appEvidenceUriSchema("Proof must be a hardened Skillsroom evidence file or an HTTP(S) URL.");

export const submitManualFundingSchema = z.object({
  amount_minor: z.coerce.number().int().min(10_000).max(10_000_000),
  transfer_reference: z.string().trim().min(3).max(120).optional(),
  sender_account_name: z.string().trim().min(2).max(120),
  sender_bank_name: z.string().trim().min(2).max(120),
  proof_url: proofUriSchema,
  proof_note: z.string().trim().min(2).max(500).optional()
});

export const listFundingSubmissionsQuerySchema = z.object({
  status: z.enum(["submitted", "approved", "rejected", "cancelled"]).optional()
});

export const fundingSubmissionParamsSchema = z.object({
  id: z.string().uuid()
});

export const reviewFundingSubmissionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().min(2).max(500).optional()
});
