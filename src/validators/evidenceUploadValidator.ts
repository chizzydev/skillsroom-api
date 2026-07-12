import { z } from "zod";

export const evidenceUploadContextSchema = z.enum(["match_room", "tournament", "wallet"]);

export const initiateEvidenceUploadSchema = z.object({
  context_type: evidenceUploadContextSchema,
  context_id: z.string().trim().min(1).max(120),
  original_name: z.string().trim().min(1).max(180).optional(),
  mime_type: z.enum(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]),
  byte_size: z.coerce.number().int().positive().max(80 * 1024 * 1024).optional()
});

export const evidenceUploadParamsSchema = z.object({
  uploadId: z.string().uuid()
});

export type InitiateEvidenceUploadInput = z.infer<typeof initiateEvidenceUploadSchema>;
