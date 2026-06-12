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

export type TeamRoleAssignmentRow = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  username: string | null;
  profile_display_name: string | null;
  user_role: UserRole;
  user_status: "active" | "locked" | "disabled";
  team_member_id: string | null;
  team_role: UserRole | null;
  team_status: "invited" | "active" | "suspended" | "removed" | null;
  is_platform_owner: boolean;
  ownership_percentage: string | null;
  invited_by_user_id: string | null;
  activated_at: string | null;
  suspended_at: string | null;
  removed_at: string | null;
  created_at: string;
  updated_at: string;
  team_updated_at: string | null;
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
  },

  listRoleAssignments: async (db: Queryable = dbPool): Promise<TeamRoleAssignmentRow[]> => {
    const result = await db.query<TeamRoleAssignmentRow>(
      `SELECT
         u.id AS user_id,
         u.email,
         u.display_name,
         p.username,
         p.display_name AS profile_display_name,
         u.role AS user_role,
         u.status AS user_status,
         tm.id::text AS team_member_id,
         tm.role AS team_role,
         tm.status AS team_status,
         COALESCE(tm.is_platform_owner, FALSE) AS is_platform_owner,
         tm.ownership_percentage::text AS ownership_percentage,
         tm.invited_by_user_id,
         tm.activated_at,
         tm.suspended_at,
         tm.removed_at,
         u.created_at,
         u.updated_at,
         tm.updated_at AS team_updated_at
       FROM app_users u
       LEFT JOIN player_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT *
         FROM team_members
         WHERE user_id = u.id
           AND status IN ('invited', 'active', 'suspended')
         ORDER BY created_at DESC
         LIMIT 1
       ) tm ON TRUE
       ORDER BY
         CASE u.role
           WHEN 'owner' THEN 0
           WHEN 'admin' THEN 1
           WHEN 'moderator' THEN 2
           WHEN 'support' THEN 3
           ELSE 4
         END,
         COALESCE(p.username, u.display_name, u.email, u.id) ASC`
    );

    return result.rows;
  },

  setAppUserRole: async (userId: string, role: UserRole, db: Queryable = dbPool): Promise<void> => {
    const result = await db.query(
      `UPDATE app_users
       SET role = $2::user_role,
           updated_at = NOW()
       WHERE id = $1`,
      [userId, role]
    );

    if ((result.rowCount ?? 0) === 0) {
      throw new Error("Target user role update failed.");
    }
  },

  activateOpsMembership: async (
    input: { userId: string; role: Exclude<UserRole, "player" | "owner">; invitedByUserId: string },
    db: Queryable = dbPool
  ): Promise<TeamMemberRow> => {
    const result = await db.query<TeamMemberRow>(
      `INSERT INTO team_members (
         user_id,
         role,
         status,
         is_platform_owner,
         ownership_percentage,
         invited_by_user_id,
         activated_at
       )
       VALUES ($1, $2::user_role, 'active', FALSE, 0, $3, NOW())
       ON CONFLICT (user_id) WHERE status IN ('invited', 'active', 'suspended') DO UPDATE
         SET role = EXCLUDED.role,
             status = 'active',
             is_platform_owner = FALSE,
             ownership_percentage = 0,
             invited_by_user_id = COALESCE(team_members.invited_by_user_id, EXCLUDED.invited_by_user_id),
             activated_at = COALESCE(team_members.activated_at, NOW()),
             suspended_at = NULL,
             removed_at = NULL,
             updated_at = NOW()
       RETURNING *`,
      [input.userId, input.role, input.invitedByUserId]
    );

    const row = result.rows[0];
    if (!row) throw new Error("Team member role update failed.");
    return row;
  },

  removeOpsMembership: async (userId: string, db: Queryable = dbPool): Promise<void> => {
    await db.query(
      `UPDATE team_members
       SET status = 'removed',
           removed_at = NOW(),
           updated_at = NOW()
       WHERE user_id = $1
         AND is_platform_owner = FALSE
         AND status IN ('invited', 'active', 'suspended')`,
      [userId]
    );
  }
};
