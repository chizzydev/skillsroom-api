import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

const mutatingMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function normalizeOrigin(value?: string) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function trustedOrigin(req: Request, _res: Response, next: NextFunction) {
  if (!mutatingMethods.has(req.method)) {
    next();
    return;
  }

  const origin = normalizeOrigin(req.header("origin"));
  const referer = normalizeOrigin(req.header("referer"));
  const source = origin ?? referer;

  if (!source && env.NODE_ENV !== "production") {
    next();
    return;
  }

  const allowed = new Set([normalizeOrigin(env.WEB_APP_ORIGIN), normalizeOrigin(env.API_BASE_URL)]);
  if (!source || !allowed.has(source)) {
    next(new AppError("Cross-origin mutation blocked.", 403, "CROSS_ORIGIN_MUTATION_BLOCKED"));
    return;
  }

  next();
}
