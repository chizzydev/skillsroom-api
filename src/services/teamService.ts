import { dbPool } from "../config/db.js";
import { authQueries } from "../db/queries/authQueries.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { teamQueries } from "../db/queries/teamQueries.js";
import type { AuthAttemptContext, AuthenticatedUser, UserRole } from "../types/auth.js";
import { AppError } from "../utils/AppError.js";

type AssignableRole = Exclude<UserRole, "owner">;
const opsRoles = new Set<UserRole>(["support", "moderator", "admin"]);

function requireOwner(actor: AuthenticatedUser) {
  if (actor.role !== "owner") {
    throw new AppError("Only the platform owner can change team roles.", 403, "OWNER_ROLE_REQUIRED");
  }
}

export const teamService = {
  listMembers: async (actor: AuthenticatedUser) => {
    requireOwner(actor);
    return teamQueries.listRoleAssignments();
  },

  updateRole: async (input: {
    actor: AuthenticatedUser;
    userId: string;
    role: AssignableRole;
    note?: string;
    context?: AuthAttemptContext;
  }) => {
    requireOwner(input.actor);

    const client = await dbPool.connect();
    try {
      await client.query("BEGIN");
      const target = await appUserQueries.findById(input.userId, client);
      if (!target) {
        throw new AppError("Target user was not found.", 404, "TEAM_USER_NOT_FOUND");
      }
      const targetMembership = await teamQueries.findActiveByUserId(target.id, client);
      if (target.role === "owner" || targetMembership?.is_platform_owner || target.id === input.actor.id) {
        throw new AppError("The platform owner role cannot be changed from this page.", 409, "OWNER_ROLE_PROTECTED");
      }

      await teamQueries.setAppUserRole(target.id, input.role, client);
      if (opsRoles.has(input.role)) {
        await teamQueries.activateOpsMembership(
          { userId: target.id, role: input.role as Exclude<UserRole, "player" | "owner">, invitedByUserId: input.actor.id },
          client
        );
      } else {
        await teamQueries.removeOpsMembership(target.id, client);
      }

      await authQueries.recordAuditEvent(
        {
          eventName: "team.role_updated",
          userId: input.actor.id,
          sessionId: input.actor.sessionId,
          email: input.actor.email,
          userAgent: input.context?.userAgent,
          metadata: {
            target_user_id: target.id,
            previous_role: target.role,
            new_role: input.role,
            note: input.note || undefined
          }
        },
        client
      );

      await client.query("COMMIT");
      return teamQueries.listRoleAssignments();
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
};
