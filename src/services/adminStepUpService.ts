import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { securityPolicy } from "../config/securityPolicy.js";
import type { AuthenticatedUser } from "../types/auth.js";
import { AppError } from "../utils/AppError.js";

function sign(userId: string, timestampMs: number) {
  return createHmac("sha256", env.ADMIN_STEP_UP_SECRET)
    .update(`${userId}.${timestampMs}`)
    .digest("base64url");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createStepUpToken(user: AuthenticatedUser, issuedAtMs = Date.now()) {
  if (env.NODE_ENV === "production") {
    throw new AppError("Step-up token issuing is not exposed by the API in production.", 403, "STEP_UP_ISSUE_DISABLED");
  }

  return `${issuedAtMs}.${sign(user.id, issuedAtMs)}`;
}

export function verifyStepUpToken(user: AuthenticatedUser, token?: string) {
  if (!env.ADMIN_STEP_UP_REQUIRED && !token) return;
  if (!token) {
    throw new AppError("Recent admin step-up is required.", 403, "ADMIN_STEP_UP_REQUIRED");
  }

  const [timestampValue, providedSignature] = token.split(".");
  const timestampMs = Number(timestampValue);
  if (!Number.isFinite(timestampMs) || !providedSignature) {
    throw new AppError("Admin step-up token is invalid.", 403, "ADMIN_STEP_UP_INVALID");
  }

  const windowMs = securityPolicy.adminActions.sensitiveStepUpWindowMinutes * 60 * 1000;
  if (Date.now() - timestampMs > windowMs || timestampMs > Date.now() + 30_000) {
    throw new AppError("Admin step-up has expired.", 403, "ADMIN_STEP_UP_EXPIRED");
  }

  const expectedSignature = sign(user.id, timestampMs);
  if (!safeEqual(providedSignature, expectedSignature)) {
    throw new AppError("Admin step-up token is invalid.", 403, "ADMIN_STEP_UP_INVALID");
  }
}
