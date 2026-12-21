
import { Router } from "express";

import {
  register,
  login,
  logout,
  verifyEmail,
  resendVerificationCode,
} from "../controllers/auth.controller";

import {
  forgotPassword,
  resendPasswordReset,
  resetPassword,
} from "../controllers/password-reset.controller";

import { getCurrentUser } from "../controllers/session.controller";
import { authenticate } from "../middleware/auth.middleware";
import logoUpload from "../middleware/logo-upload";

import {
  loginLimiter,
  registerLimiter,
  resendLimiter,
  verifyLimiter,
  forgotPasswordLimiter,
  resendPasswordResetLimiter,
  resetPasswordLimiter,
} from "../middleware/rate-limit";

const router = Router();

router.post(
  "/register",
  registerLimiter,
  logoUpload.single("businessLogo"),
  register
);

router.post("/login", loginLimiter, login);

router.post("/verify-email", verifyLimiter, verifyEmail);

router.post("/resend-code", resendLimiter, resendVerificationCode);

// PASSWORD RECOVERY
router.post(
  "/forgot-password",
  forgotPasswordLimiter,
  forgotPassword
);

router.post(
  "/resend-reset",
  resendPasswordResetLimiter,
  resendPasswordReset
);

router.post(
  "/reset-password",
  resetPasswordLimiter,
  resetPassword
);

router.get("/me", authenticate, getCurrentUser);

router.post("/logout", authenticate, logout);

export default router;
