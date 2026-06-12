import { z } from "zod";

export const teamRoleParamsSchema = z.object({
  userId: z.string().trim().min(2).max(160)
});

export const updateTeamRoleSchema = z.object({
  role: z.enum(["player", "support", "moderator", "admin"]),
  note: z.string().trim().max(500).optional()
});
