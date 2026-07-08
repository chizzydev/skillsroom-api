import { Resend } from "resend";
import { env } from "../config/env.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { communityQueries } from "../db/queries/communityQueries.js";
import type { NotificationPreference, UserNotification } from "../types/domain.js";
import { logger } from "../utils/logger.js";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

type EmailNotificationPayload = Pick<UserNotification, "user_id" | "title" | "body" | "action_url" | "notification_type">;

function isNotificationTypeAllowed(notificationType: string, preferences: NotificationPreference) {
  if (!preferences.email_enabled) return false;
  if (notificationType.startsWith("room_invite")) return preferences.room_invites_enabled;
  if (notificationType.startsWith("platform_announcement")) return true;
  if (notificationType.startsWith("marketing")) return preferences.marketing_enabled;
  return preferences.match_updates_enabled;
}

function emailBody(notification: EmailNotificationPayload) {
  const lines = [
    notification.title,
    "",
    notification.body
  ];

  if (notification.action_url) {
    lines.push("", `Open in Skillsroom: ${new URL(notification.action_url, env.WEB_APP_ORIGIN).toString()}`);
  }

  lines.push("", "You can manage notification preferences from your Skillsroom inbox.");
  return lines.join("\n");
}

export function emailNotificationsConfigured() {
  return Boolean(resend && env.RESEND_FROM_EMAIL);
}

async function deliverNotificationEmail(notification: EmailNotificationPayload) {
  if (!resend || !env.RESEND_FROM_EMAIL) return;

  const [user, preferences] = await Promise.all([
    appUserQueries.findById(notification.user_id),
    communityQueries.getPreferences(notification.user_id)
  ]);

  if (!user?.email) return;
  if (!isNotificationTypeAllowed(notification.notification_type, preferences)) return;

  await resend.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to: user.email,
    replyTo: env.RESEND_REPLY_TO_EMAIL,
    subject: `Skillsroom: ${notification.title}`,
    text: emailBody(notification)
  });
}

export function scheduleNotificationEmails(notifications: UserNotification[]) {
  if (!notifications.length || !emailNotificationsConfigured()) return;

  queueMicrotask(() => {
    void Promise.allSettled(notifications.map((notification) => deliverNotificationEmail(notification))).then((results) => {
      const rejected = results.filter((result) => result.status === "rejected");
      if (rejected.length) {
        logger.warn({ count: rejected.length }, "Some notification emails failed to send.");
      }
    });
  });
}

export function scheduleNotificationEmailPayloads(notifications: EmailNotificationPayload[]) {
  if (!notifications.length || !emailNotificationsConfigured()) return;

  queueMicrotask(() => {
    void Promise.allSettled(notifications.map((notification) => deliverNotificationEmail(notification))).then((results) => {
      const rejected = results.filter((result) => result.status === "rejected");
      if (rejected.length) {
        logger.warn({ count: rejected.length }, "Some notification emails failed to send.");
      }
    });
  });
}
