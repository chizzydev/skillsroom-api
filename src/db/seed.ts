import { dbPool } from "../config/db.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../services/passwordService.js";

export async function seedCoreDomain() {
  const client = await dbPool.connect();
  try {
    await client.query("BEGIN");
    const gameResult = await client.query<{ id: string }>(
      `INSERT INTO games (slug, name, platform, status)
       VALUES ('cod-mobile', 'Call of Duty Mobile', 'mobile', 'active')
       ON CONFLICT (slug) DO UPDATE
         SET name = EXCLUDED.name,
             platform = EXCLUDED.platform,
             status = EXCLUDED.status,
             updated_at = NOW()
       RETURNING id`
    );

    const gameId = gameResult.rows[0]?.id;
    if (!gameId) throw new Error("COD Mobile seed failed.");

    await client.query(
      `INSERT INTO match_rulesets (
         game_id,
         slug,
         title,
         summary,
         rules,
         evidence_requirements,
         status
       )
       VALUES (
         $1,
         'cod-mobile-1v1-beta',
         'COD Mobile 1v1 Closed Beta',
         'Private 1v1 rooms with pre-match lobby proof, post-match result proof, and admin review.',
         $2::jsonb,
         $3::jsonb,
         'active'
       )
       ON CONFLICT (game_id, slug) DO UPDATE
         SET title = EXCLUDED.title,
             summary = EXCLUDED.summary,
             rules = EXCLUDED.rules,
             evidence_requirements = EXCLUDED.evidence_requirements,
             status = EXCLUDED.status,
             updated_at = NOW()`,
      [
        gameId,
        JSON.stringify({
          game_mode: "1v1",
          private_room_required: true,
          result_upload_deadline_minutes: 15,
          disconnect_rule: "Admin review required when either player reports disconnect."
        }),
        JSON.stringify({
          pre_match: ["lobby_screenshot", "opponent_uid_visible"],
          post_match: ["scoreboard_screenshot"],
          optional: ["short_video_clip"]
        })
      ]
    );

    if (env.SKILL_ROOMS_OWNER_EMAIL && env.SKILL_ROOMS_OWNER_PASSWORD) {
      const existingOwner = await client.query<{ id: string }>(
        "SELECT id FROM app_users WHERE LOWER(email) = LOWER($1) LIMIT 1",
        [env.SKILL_ROOMS_OWNER_EMAIL]
      );
      const ownerId = existingOwner.rows[0]?.id ?? randomUUID();

      await client.query(
        `INSERT INTO app_users (id, email, display_name, role, status)
         VALUES ($1, $2, $3, 'owner', 'active')
         ON CONFLICT (id) DO UPDATE
           SET email = EXCLUDED.email,
               display_name = COALESCE(app_users.display_name, EXCLUDED.display_name),
               role = 'owner',
               status = 'active',
               updated_at = NOW()`,
        [ownerId, env.SKILL_ROOMS_OWNER_EMAIL, "Skillsroom Owner"]
      );

      if (!ownerId) throw new Error("Owner seed failed.");

      await client.query(
        `INSERT INTO auth_password_credentials (user_id, password_hash)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE
           SET password_hash = EXCLUDED.password_hash,
               password_updated_at = NOW(),
               updated_at = NOW()`,
        [ownerId, await hashPassword(env.SKILL_ROOMS_OWNER_PASSWORD)]
      );

      await client.query(
        `INSERT INTO team_members (user_id, role, status, is_platform_owner, ownership_percentage, activated_at)
         VALUES ($1, 'owner', 'active', TRUE, 100, NOW())
         ON CONFLICT (is_platform_owner) WHERE is_platform_owner = TRUE DO UPDATE
           SET user_id = EXCLUDED.user_id,
               role = 'owner',
               status = 'active',
               ownership_percentage = 100,
               activated_at = COALESCE(team_members.activated_at, NOW()),
               updated_at = NOW()`,
        [ownerId]
      );
    }

    await client.query("COMMIT");
    logger.info("Core domain seed completed");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedCoreDomain()
    .catch((error) => {
      logger.error({ err: error }, "Seed failed");
      process.exitCode = 1;
    })
    .finally(async () => {
      await dbPool.end();
    });
}
