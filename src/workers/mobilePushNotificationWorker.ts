import { mobilePushNotificationService } from "../services/mobilePushNotificationService.js";
import { logger } from "../utils/logger.js";

let started = false;

export function startMobilePushNotificationWorker() {
  if (started) return;
  started = true;

  setInterval(() => {
    void mobilePushNotificationService.processPending().catch((error) => {
      logger.warn({ err: error }, "Mobile push notification worker failed.");
    });
  }, 30_000).unref();

  mobilePushNotificationService.kick();
}
