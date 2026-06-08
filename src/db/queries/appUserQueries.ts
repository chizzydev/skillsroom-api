import type { UserRole } from "../../types/auth.js";
import type { Queryable } from "../dbTypes.js";
import { dbPool } from "../../config/db.js";

type AccountStatus = "active" | "locked" | "disabled";
type ModerationStatus = "clear" | "watchlisted" | "restricted" | "suspended" | "banned";

export type AppUserRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  role: UserRole;
  status: AccountStatus;
  moderation_status: ModerationStatus;
  created_at: string;
  updated_at: string;
};

type UpsertAppUserInput = {
  id: string;
  email?: string;
  displayName?: string;
  role?: UserRole;
  status?: AccountStatus;
};

export const appUserQueries = {
  upsert: async (input: UpsertAppUserInput, db: Queryable = dbPool): Promise<AppUserRow> => {
    const result = await db.query<AppUserRow>(
      `INSERT INTO app_users (id, email, display_name, role, status)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE
         SET email = COALESCE(EXCLUDED.email, app_users.email),
             display_name = COALESCE(EXCLUDED.display_name, app_users.display_name),
             role = EXCLUDED.role,
             status = EXCLUDED.status,
             updated_at = NOW()
       RETURNING *`,
      [
        input.id,
        input.email ?? null,
        input.displayName ?? null,
        input.role ?? "player",
        input.status ?? "active"
      ]
    );

    const row = result.rows[0];
    if (!row) throw new Error("App user upsert failed.");
    return row;
  },

  findById: async (id: string, db: Queryable = dbPool): Promise<AppUserRow | null> => {
    const result = await db.query<AppUserRow>("SELECT * FROM app_users WHERE id = $1", [id]);
    return result.rows[0] ?? null;
  },

  findByEmail: async (email: string, db: Queryable = dbPool): Promise<AppUserRow | null> => {
    const result = await db.query<AppUserRow>(
      "SELECT * FROM app_users WHERE LOWER(email) = LOWER($1) LIMIT 1",
      [email]
    );
    return result.rows[0] ?? null;
  },

  findByEmailOrUsername: async (identifier: string, db: Queryable = dbPool): Promise<AppUserRow | null> => {
    const normalized = identifier.trim().toLowerCase();
    const result = await db.query<AppUserRow>(
      `SELECT u.*
       FROM app_users u
       LEFT JOIN player_profiles p ON p.user_id = u.id
       WHERE LOWER(u.email) = $1
          OR p.username_normalized = $1
       LIMIT 1`,
      [normalized]
    );
    return result.rows[0] ?? null;
  },

  hasPlatformOwner: async (db: Queryable = dbPool): Promise<boolean> => {
    const result = await db.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM team_members
         WHERE is_platform_owner = TRUE
           AND status = 'active'
       )`
    );
    return Boolean(result.rows[0]?.exists);
  }
};
