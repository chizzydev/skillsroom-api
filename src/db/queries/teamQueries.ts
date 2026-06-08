import { dbPool } from "../../config/db.js";
import type { UserRole } from "../../types/auth.js";
import type { Queryable } from "../dbTypes.js";

export type TeamMemberRow = {
  id: string;
  user_id: string;
  role: UserRole;
  status: "invited" | "active" | "suspended" | "removed";
  is_platform_owner: boolean;
  ownership_percentage: string;
  invited_by_user_id: string | null;
  activated_at: string | null;
  suspended_at: string | null;
  removed_at: string | null;
  created_at: string;
  updated_at: string;
};

export const teamQueries = {
  createOwner: async (userId: string, db: Queryable = dbPool): Promise<TeamMemberRow> => {
    const result = await db.query<TeamMemberRow>(
      `INSERT INTO team_members (
         user_id,
         role,
         status,
         is_platform_owner,
         ownership_percentage,
         activated_at
       )
       VALUES ($1, 'owner', 'active', TRUE, 100, NOW())
       RETURNING *`,
      [userId]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Owner team member creation failed.");
    return row;
  },

  findActiveByUserId: async (userId: string, db: Queryable = dbPool): Promise<TeamMemberRow | null> => {
    const result = await db.query<TeamMemberRow>(
      `SELECT * FROM team_members
       WHERE user_id = $1 AND status IN ('active', 'suspended')
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    );

    return result.rows[0] ?? null;
  }
};
