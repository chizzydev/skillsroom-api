import rateLimit from "express-rate-limit";

export const apiRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 240,
  standardHeaders: true,
  legacyHeaders: false
});

export const sensitiveMutationLimiter = rateLimit({
  windowMs: 5 * 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false
});

export const tournamentPlayerMutationLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: {
      code: "TOURNAMENT_PLAYER_RATE_LIMITED",
      message: "Too many tournament actions. Please slow down and try again shortly."
    }
  }
});

export const tournamentMoneyMutationLimiter = rateLimit({
  windowMs: 5 * 60_000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: {
      code: "TOURNAMENT_MONEY_RATE_LIMITED",
      message: "Too many tournament funding actions. Please wait before submitting again."
    }
  }
});

export const tournamentAdminMutationLimiter = rateLimit({
  windowMs: 5 * 60_000,
  limit: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: {
      code: "TOURNAMENT_ADMIN_RATE_LIMITED",
      message: "Too many tournament admin actions. Please wait before retrying."
    }
  }
});
