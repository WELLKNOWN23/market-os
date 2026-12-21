import rateLimit from "express-rate-limit";

function limiter(max: number, windowMinutes: number, message: string) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({ success: false, message }),
  });
}

export const apiLimiter = limiter(
  300,
  15,
  "Too many requests. Please slow down and try again shortly."
);
export const loginLimiter = limiter(
  10,
  15,
  "Too many sign-in attempts. Please try again in 15 minutes."
);
export const registerLimiter = limiter(
  10,
  60,
  "Too many registration attempts. Please try again later."
);
export const verifyLimiter = limiter(
  10,
  15,
  "Too many verification attempts. Please try again in 15 minutes."
);
export const resendLimiter = limiter(
  5,
  15,
  "Too many code requests. Please try again in 15 minutes."
);

export const forgotPasswordLimiter = limiter(
  5,
  15,
  "Too many password-reset requests. Please try again in 15 minutes."
);

export const resendPasswordResetLimiter = limiter(
  3,
  15,
  "Too many reset emails requested. Please try again in 15 minutes."
);

export const resetPasswordLimiter = limiter(
  10,
  15,
  "Too many password-reset attempts. Please try again in 15 minutes."
);
