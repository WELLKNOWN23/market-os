
import type { Request, Response } from "express";
import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../config/prisma";
import {
  EmailDeliveryError,
  sendPasswordResetEmail,
} from "../services/email.service";

const RESET_DURATION = 15 * 60 * 1000;
const RESEND_INTERVAL = 60 * 1000;
const MAX_RESET_ATTEMPTS = 5;

const NEUTRAL_MESSAGE =
  "If an active account exists with this email, password reset instructions will be sent.";

const emailSchema = z.object({
  email: z.string().trim().email().max(255),
});

const resetSchema = z.object({
  token: z.string().min(32).max(256),
  password: z.string().min(8).max(128),
});

function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function safeCompare(a: string, b: string): boolean {
  const first = Buffer.from(a, "hex");
  const second = Buffer.from(b, "hex");

  return (
    first.length === second.length &&
    first.length > 0 &&
    timingSafeEqual(first, second)
  );
}

function getFrontendUrl(): string {
  const url = process.env.FRONTEND_URL?.trim();

  if (!url) {
    throw new Error("FRONTEND_URL is not configured.");
  }

  return url.replace(/\/+$/, "");
}

async function sendResetLink(
  email: string,
  fullName: string
) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(token);
  const now = new Date();

  const resetUrl =
    `${getFrontendUrl()}/reset-password?token=${token}`;

  await sendPasswordResetEmail(email, fullName, resetUrl);

  await prisma.user.update({
    where: { email },
    data: {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: new Date(
        now.getTime() + RESET_DURATION
      ),
      passwordResetLastSentAt: now,
      passwordResetAttempts: 0,
    },
  });
}

async function requestReset(
  req: Request,
  res: Response
) {
  try {
    const parsed = emailSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email address.",
      });
    }

    const email = parsed.data.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.isActive || !user.emailVerified) {
      return res.json({
        success: true,
        message: NEUTRAL_MESSAGE,
      });
    }

    const now = new Date();

    if (
      user.passwordResetLastSentAt &&
      now.getTime() - user.passwordResetLastSentAt.getTime() <
        RESEND_INTERVAL
    ) {
      return res.status(429).json({
        success: false,
        message: "Please wait before requesting another reset email.",
      });
    }

    await sendResetLink(email, user.fullName);

    return res.json({
      success: true,
      message: NEUTRAL_MESSAGE,
    });
  } catch (error) {
    console.error("Password reset request failed:", error);

    if (error instanceof EmailDeliveryError) {
      return res.status(503).json({
        success: false,
        message: "We could not send the reset email. Please try again shortly.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to process your request. Please try again.",
    });
  }
}

export async function forgotPassword(
  req: Request,
  res: Response
) {
  return requestReset(req, res);
}

export async function resendPasswordReset(
  req: Request,
  res: Response
) {
  return requestReset(req, res);
}

export async function resetPassword(
  req: Request,
  res: Response
) {
  try {
    const parsed = resetSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid reset token and password of at least 8 characters.",
      });
    }

    const tokenHash = hashResetToken(parsed.data.token);
    const now = new Date();

    const user = await prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: now },
        isActive: true,
        emailVerified: true,
      },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "This reset link is invalid or has expired. Request a new one.",
      });
    }

    if (user.passwordResetAttempts >= MAX_RESET_ATTEMPTS) {
      return res.status(429).json({
        success: false,
        message: "Too many attempts. Request a new reset link.",
      });
    }

    const passwordHash = await bcrypt.hash(
      parsed.data.password,
      12
    );

    const updated = await prisma.user.updateMany({
      where: {
        id: user.id,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
        passwordResetAttempts: { lt: MAX_RESET_ATTEMPTS },
      },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        passwordResetLastSentAt: null,
        passwordResetAttempts: 0,
      },
    });

    if (updated.count !== 1) {
      return res.status(400).json({
        success: false,
        message: "Reset failed. Request a new password-reset link.",
      });
    }

    return res.json({
      success: true,
      message: "Password reset successful. Please sign in with your new password.",
    });
  } catch (error) {
    console.error("Password reset failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reset your password. Please try again.",
    });
  }
}
