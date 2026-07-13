import { Resend } from "resend";
import { env } from "../config/env.js";
import { internalJobQueries } from "../db/queries/internalJobQueries.js";
import { appUserQueries } from "../db/queries/appUserQueries.js";
import { communityQueries } from "../db/queries/communityQueries.js";
import type { NotificationPreference, UserNotification } from "../types/domain.js";
import { logger } from "../utils/logger.js";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

export type EmailNotificationPayload = Pick<UserNotification, "user_id" | "title" | "body" | "action_url" | "notification_type">;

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
  void enqueueNotificationEmailBatch(notifications).catch((error) => {
    logger.warn({ err: error }, "Notification email job enqueue failed.");
  });
}

export function scheduleNotificationEmailPayloads(notifications: EmailNotificationPayload[]) {
  if (!notifications.length || !emailNotificationsConfigured()) return;
  void enqueueNotificationEmailBatch(notifications).catch((error) => {
    logger.warn({ err: error }, "Notification email job enqueue failed.");
  });
}

export async function enqueueNotificationEmailBatch(notifications: EmailNotificationPayload[]) {
  if (!notifications.length || !emailNotificationsConfigured()) return null;
  return internalJobQueries.enqueue({
    kind: "notification.email_batch",
    payload: { notifications },
    priority: 80,
    maxAttempts: 3
  });
}

export async function deliverNotificationEmailBatch(notifications: EmailNotificationPayload[]) {
  if (!notifications.length || !emailNotificationsConfigured()) return { sent: 0, failed: 0 };
  const results = await Promise.allSettled(notifications.map((notification) => deliverNotificationEmail(notification)));
  const failed = results.filter((result) => result.status === "rejected").length;
  if (failed) {
    logger.warn({ count: failed }, "Some notification emails failed to send.");
  }
  return { sent: results.length - failed, failed };
}
