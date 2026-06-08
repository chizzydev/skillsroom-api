import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  const appError =
    error instanceof AppError
      ? error
      : new AppError("Something went wrong.", 500, "INTERNAL_SERVER_ERROR");

  if (appError.statusCode >= 500) {
    logger.error({ err: error, requestId: req.requestId }, "Unhandled request error");
  }

  res.status(appError.statusCode).json({
    ok: false,
    error: {
      code: appError.code,
      message: appError.message,
      requestId: req.requestId,
      details: env.NODE_ENV === "production" ? undefined : appError.details
    }
  });
}
