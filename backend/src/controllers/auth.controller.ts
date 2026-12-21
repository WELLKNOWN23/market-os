
import type { Request, Response } from "express";
import {
  createHmac,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client";
import { prisma } from "../config/prisma";
import { keyHashCandidates } from "../lib/keys";
import {
  EmailDeliveryError,
  sendVerificationEmail,
  type EmailFailureReason,
} from "../services/email.service";

const COOKIE_NAME = "marketos_token";
const SESSION_DURATION = 7 * 24 * 60 * 60 * 1000;
const CODE_DURATION = 10 * 60 * 1000;
const RESEND_INTERVAL = 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

const RESEND_NEUTRAL_MESSAGE =
  "If this email has a registration awaiting verification, a new code has been sent.";

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  businessName: z.string().trim().min(2).max(120),
  businessType: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(30),
  address: z.string().trim().min(3).max(255),
  invitationKey: z.string().trim().min(8).max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

const verificationSchema = z.object({
  email: z.string().trim().email().max(255),
  code: z.string().regex(/^\d{6}$/, "Enter a valid 6-digit code."),
});

const resendSchema = z.object({
  email: z.string().trim().email().max(255),
});

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or too short.");
  }

  return secret;
}

function hashVerificationCode(email: string, code: string): string {
  return createHmac("sha256", getJwtSecret())
    .update(`${email.toLowerCase()}:${code}`)
    .digest("hex");
}

function generateVerificationCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function safeCompare(a: string, b: string): boolean {
  try {
    const first = Buffer.from(a, "hex");
    const second = Buffer.from(b, "hex");

    return (
      first.length === second.length &&
      first.length > 0 &&
      timingSafeEqual(first, second)
    );
  } catch {
    return false;
  }
}

function setSessionCookie(
  res: Response,
  user: {
    id: string;
    role: "USER" | "DEVELOPER_ADMIN";
    tokenVersion: number;
  }
) {
  const token = jwt.sign(
    {
      userId: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    },
    getJwtSecret(),
    { expiresIn: "7d" }
  );

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_DURATION,
    path: "/",
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

function describeEmailFailure(reason: EmailFailureReason): {
  status: number;
  message: string;
} {
  switch (reason) {
    case "RECIPIENT_RESTRICTED":
      return {
        status: 422,
        message:
          "Our email service is in test mode and can only deliver to approved test addresses. Please use an approved email address or contact support.",
      };

    case "INVALID_RECIPIENT":
      return {
        status: 422,
        message:
          "The email provider rejected this email address. Check the address and try again.",
      };

    case "RATE_LIMITED":
      return {
        status: 429,
        message:
          "Too many emails have been sent recently. Please try again in a few minutes.",
      };

    case "PROVIDER_UNAVAILABLE":
      return {
        status: 503,
        message:
          "The email service is temporarily unavailable. Please try again shortly.",
      };

    case "CONFIG_MISSING":
    case "INVALID_CREDENTIALS":
    case "INVALID_SENDER":
      return {
        status: 503,
        message:
          "Email delivery is not configured correctly on the server. Please contact support.",
      };

    default:
      return {
        status: 502,
        message:
          "We could not send the verification email. Please try again.",
      };
  }
}

// REGISTER: CREATE PENDING REGISTRATION ONLY
export async function register(req: Request, res: Response) {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Please check your registration details.",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    // Store the uploaded business logo URL.
    const logoUrl = req.file
      ? `/uploads/business-logos/${req.file.filename}`
      : null;

    const {
      fullName,
      email,
      password,
      businessName,
      businessType,
      phone,
      address,
      invitationKey,
    } = parsed.data;

    const normalizedEmail = email.toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    const keyHashes = keyHashCandidates(invitationKey);

    const code = generateVerificationCode();
    const codeHash = hashVerificationCode(normalizedEmail, code);
    const now = new Date();

    const pending = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });

      if (existingUser) {
        throw new Error("EMAIL_ALREADY_REGISTERED");
      }

      const existingPending = await tx.pendingRegistration.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });

      if (existingPending) {
        throw new Error("REGISTRATION_ALREADY_PENDING");
      }

      const key = await tx.invitationKey.findFirst({
        where: {
          keyHash: { in: keyHashes },
        },
      });

      if (!key) {
        throw new Error("INVALID_INVITATION_KEY");
      }

      if (
        key.redeemedAt ||
        key.redeemedById ||
        key.revokedAt ||
        (key.expiresAt && key.expiresAt <= now)
      ) {
        throw new Error("INVITATION_KEY_UNAVAILABLE");
      }

      const existingReservation =
        await tx.pendingRegistration.findUnique({
          where: { invitationKeyId: key.id },
          select: { id: true },
        });

      if (existingReservation) {
        throw new Error("INVITATION_KEY_RESERVED");
      }

      return tx.pendingRegistration.create({
        data: {
          fullName,
          email: normalizedEmail,
          passwordHash,
          businessName,
          businessType,
          phone,
          address,
          logoUrl,
          invitationKeyId: key.id,
          emailVerificationCodeHash: codeHash,
          emailVerificationExpiresAt: new Date(
            now.getTime() + CODE_DURATION
          ),
          emailVerificationLastSentAt: null,
          emailVerificationAttempts: 0,
        },
      });
    });

    let emailSent = false;

    try {
      await sendVerificationEmail(
        normalizedEmail,
        fullName,
        code
      );

      emailSent = true;

      await prisma.pendingRegistration.update({
        where: { id: pending.id },
        data: {
          emailVerificationLastSentAt: new Date(),
        },
      });
    } catch (emailError) {
      console.error(
        "Registration email delivery failed:",
        emailError
      );
    }

    return res.status(201).json({
      success: true,
      verificationRequired: true,
      emailSent,
      message: emailSent
        ? "Registration started. Check your email for your six-digit verification code."
        : "Your registration is pending, but the email could not be delivered. Please try Resend code.",
      user: {
        fullName: pending.fullName,
        email: pending.email,
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      const messages: Record<string, string> = {
        EMAIL_ALREADY_REGISTERED:
          "An account with this email already exists.",
        REGISTRATION_ALREADY_PENDING:
          "A registration with this email is already awaiting verification. Please use Resend code.",
        INVALID_INVITATION_KEY:
          "This invitation key is invalid.",
        INVITATION_KEY_UNAVAILABLE:
          "This invitation key has expired, been used, or been revoked.",
        INVITATION_KEY_RESERVED:
          "This invitation key is currently reserved by another pending registration.",
      };

      if (messages[error.message]) {
        return res.status(409).json({
          success: false,
          message: messages[error.message],
        });
      }
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({
        success: false,
        message:
          "This email or invitation key is already in use or reserved.",
      });
    }

    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to start registration. Please try again.",
    });
  }
}

// VERIFY EMAIL AND CREATE THE REAL ACCOUNT
export async function verifyEmail(req: Request, res: Response) {
  try {
    const parsed = verificationSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Enter your email and a valid six-digit code.",
      });
    }

    const email = parsed.data.email.toLowerCase();
    const codeHash = hashVerificationCode(email, parsed.data.code);
    const now = new Date();

    const pending = await prisma.pendingRegistration.findUnique({
      where: { email },
    });

    // Support older accounts created before pending registration
    // was introduced. Their existing verification records are preserved.
    if (!pending) {
      const legacyUser = await prisma.user.findUnique({
        where: { email },
      });

      if (!legacyUser) {
        return res.status(400).json({
          success: false,
          message: "Invalid verification request.",
        });
      }

      if (legacyUser.emailVerified) {
        return res.json({
          success: true,
          message: "Your email is already verified. You can sign in.",
        });
      }

      if (
        !legacyUser.emailVerificationCodeHash ||
        !legacyUser.emailVerificationExpiresAt ||
        legacyUser.emailVerificationExpiresAt <= now
      ) {
        return res.status(400).json({
          success: false,
          message: "Your verification code has expired. Request a new code.",
        });
      }

      if (legacyUser.emailVerificationAttempts >= MAX_CODE_ATTEMPTS) {
        return res.status(429).json({
          success: false,
          message: "Too many incorrect attempts. Request a new code.",
        });
      }

      if (
        !safeCompare(
          codeHash,
          legacyUser.emailVerificationCodeHash
        )
      ) {
        await prisma.user.updateMany({
          where: {
            id: legacyUser.id,
            emailVerified: false,
            emailVerificationAttempts: {
              lt: MAX_CODE_ATTEMPTS,
            },
          },
          data: {
            emailVerificationAttempts: { increment: 1 },
          },
        });

        return res.status(400).json({
          success: false,
          message: "Incorrect verification code.",
        });
      }

      const updated = await prisma.user.updateMany({
        where: {
          id: legacyUser.id,
          emailVerified: false,
          emailVerificationCodeHash:
            legacyUser.emailVerificationCodeHash,
          emailVerificationExpiresAt: { gt: now },
          emailVerificationAttempts: {
            lt: MAX_CODE_ATTEMPTS,
          },
        },
        data: {
          emailVerified: true,
          emailVerificationCodeHash: null,
          emailVerificationExpiresAt: null,
          emailVerificationLastSentAt: null,
          emailVerificationAttempts: 0,
        },
      });

      if (updated.count !== 1) {
        return res.status(400).json({
          success: false,
          message: "Verification failed. Request a new code.",
        });
      }

      return res.json({
        success: true,
        message: "Email verified successfully. You can now sign in.",
      });
    }

    if (
      pending.emailVerificationExpiresAt <= now
    ) {
      return res.status(400).json({
        success: false,
        message: "Your verification code has expired. Request a new code.",
      });
    }

    if (pending.emailVerificationAttempts >= MAX_CODE_ATTEMPTS) {
      return res.status(429).json({
        success: false,
        message: "Too many incorrect attempts. Request a new code.",
      });
    }

    if (
      !safeCompare(
        codeHash,
        pending.emailVerificationCodeHash
      )
    ) {
      await prisma.pendingRegistration.updateMany({
        where: {
          id: pending.id,
          emailVerificationAttempts: {
            lt: MAX_CODE_ATTEMPTS,
          },
        },
        data: {
          emailVerificationAttempts: { increment: 1 },
        },
      });

      return res.status(400).json({
        success: false,
        message: "Incorrect verification code.",
      });
    }

    await prisma.$transaction(async (tx) => {
      const currentPending =
        await tx.pendingRegistration.findUnique({
          where: { id: pending.id },
        });

      if (
        !currentPending ||
        currentPending.emailVerificationCodeHash !==
          pending.emailVerificationCodeHash ||
        currentPending.emailVerificationExpiresAt <= new Date() ||
        currentPending.emailVerificationAttempts >=
          MAX_CODE_ATTEMPTS
      ) {
        throw new Error("VERIFICATION_EXPIRED");
      }

      const existingUser = await tx.user.findUnique({
        where: { email },
        select: { id: true },
      });

      if (existingUser) {
        throw new Error("EMAIL_ALREADY_REGISTERED");
      }

      const key = await tx.invitationKey.findUnique({
        where: {
          id: currentPending.invitationKeyId,
        },
      });

      const transactionTime = new Date();

      if (
        !key ||
        key.redeemedAt ||
        key.redeemedById ||
        key.revokedAt ||
        (key.expiresAt && key.expiresAt <= transactionTime)
      ) {
        throw new Error("INVITATION_KEY_UNAVAILABLE");
      }

      const newUser = await tx.user.create({
        data: {
          fullName: currentPending.fullName,
          email: currentPending.email,
          passwordHash: currentPending.passwordHash,
          role: "USER",
          isActive: true,
          emailVerified: true,
          tokenVersion: 0,
        },
      });

      const business = await tx.business.create({
        data: {
          name: currentPending.businessName,
          businessType: currentPending.businessType,
          phone: currentPending.phone,
          address: currentPending.address,
          logoUrl: currentPending.logoUrl,
        },
      });

      await tx.businessMember.create({
        data: {
          userId: newUser.id,
          businessId: business.id,
          role: "OWNER",
        },
      });

      const redemption = await tx.invitationKey.updateMany({
        where: {
          id: key.id,
          redeemedAt: null,
          redeemedById: null,
          revokedAt: null,
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: transactionTime } },
          ],
        },
        data: {
          redeemedById: newUser.id,
          redeemedAt: transactionTime,
        },
      });

      if (redemption.count !== 1) {
        throw new Error("INVITATION_KEY_UNAVAILABLE");
      }

      await tx.pendingRegistration.delete({
        where: { id: currentPending.id },
      });
    });

    return res.json({
      success: true,
      message: "Email verified successfully. Your account has been created. You can now sign in.",
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "VERIFICATION_EXPIRED") {
        return res.status(400).json({
          success: false,
          message: "Verification failed. Request a new code and try again.",
        });
      }

      if (error.message === "INVITATION_KEY_UNAVAILABLE") {
        return res.status(409).json({
          success: false,
          message:
            "Your invitation key is no longer available. Please contact support.",
        });
      }

      if (error.message === "EMAIL_ALREADY_REGISTERED") {
        return res.status(409).json({
          success: false,
          message: "An account with this email already exists.",
        });
      }
    }

    console.error("Email verification error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify your email. Please try again.",
    });
  }
}

// RESEND VERIFICATION CODE
export async function resendVerificationCode(
  req: Request,
  res: Response
) {
  try {
    const parsed = resendSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email address.",
      });
    }

    const email = parsed.data.email.toLowerCase();

    const pending = await prisma.pendingRegistration.findUnique({
      where: { email },
    });

    if (!pending) {
      // Preserve resend support for legacy unverified users.
      const legacyUser = await prisma.user.findUnique({
        where: { email },
      });

      if (
        !legacyUser ||
        !legacyUser.isActive ||
        legacyUser.emailVerified
      ) {
        return res.json({
          success: true,
          message: RESEND_NEUTRAL_MESSAGE,
        });
      }

      const now = new Date();

      if (
        legacyUser.emailVerificationLastSentAt &&
        now.getTime() -
          legacyUser.emailVerificationLastSentAt.getTime() <
          RESEND_INTERVAL
      ) {
        const waitSeconds = Math.ceil(
          (RESEND_INTERVAL -
            (now.getTime() -
              legacyUser.emailVerificationLastSentAt.getTime())) /
            1000
        );

        return res.status(429).json({
          success: false,
          message: `Please wait ${waitSeconds} seconds before requesting another code.`,
        });
      }

      const code = generateVerificationCode();
      const codeHash = hashVerificationCode(email, code);

      try {
        await sendVerificationEmail(
          email,
          legacyUser.fullName,
          code
        );
      } catch (emailError) {
        if (emailError instanceof EmailDeliveryError) {
          const failure = describeEmailFailure(emailError.reason);

          return res.status(failure.status).json({
            success: false,
            message: failure.message,
            reason: emailError.reason,
          });
        }

        throw emailError;
      }

      await prisma.user.update({
        where: { id: legacyUser.id },
        data: {
          emailVerificationCodeHash: codeHash,
          emailVerificationExpiresAt: new Date(
            now.getTime() + CODE_DURATION
          ),
          emailVerificationLastSentAt: now,
          emailVerificationAttempts: 0,
        },
      });

      return res.json({
        success: true,
        message: RESEND_NEUTRAL_MESSAGE,
      });
    }

    const now = new Date();

    if (
      pending.emailVerificationLastSentAt &&
      now.getTime() -
        pending.emailVerificationLastSentAt.getTime() <
        RESEND_INTERVAL
    ) {
      const waitSeconds = Math.ceil(
        (RESEND_INTERVAL -
          (now.getTime() -
            pending.emailVerificationLastSentAt.getTime())) /
          1000
      );

      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSeconds} seconds before requesting another code.`,
      });
    }

    const code = generateVerificationCode();
    const codeHash = hashVerificationCode(email, code);

    try {
      await sendVerificationEmail(
        email,
        pending.fullName,
        code
      );
    } catch (emailError) {
      if (emailError instanceof EmailDeliveryError) {
        const failure = describeEmailFailure(emailError.reason);

        return res.status(failure.status).json({
          success: false,
          message: failure.message,
          reason: emailError.reason,
        });
      }

      throw emailError;
    }

    await prisma.pendingRegistration.update({
      where: { id: pending.id },
      data: {
        emailVerificationCodeHash: codeHash,
        emailVerificationExpiresAt: new Date(
          now.getTime() + CODE_DURATION
        ),
        emailVerificationLastSentAt: now,
        emailVerificationAttempts: 0,
      },
    });

    return res.json({
      success: true,
      message: RESEND_NEUTRAL_MESSAGE,
    });
  } catch (error) {
    console.error("Resend verification error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to send a new code. Please try again.",
    });
  }
}

// LOGIN
export async function login(req: Request, res: Response) {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email and password.",
      });
    }

    const email = parsed.data.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const passwordMatches = await bcrypt.compare(
      parsed.data.password,
      user.passwordHash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Your account has been suspended. Contact support.",
      });
    }

    if (!user.emailVerified) {
      return res.status(403).json({
        success: false,
        message: "Please verify your email before signing in.",
        verificationRequired: true,
      });
    }

    setSessionCookie(res, user);

    return res.json({
      success: true,
      message: "Login successful.",
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to log in. Please try again.",
    });
  }
}

// LOGOUT
export function logout(_req: Request, res: Response) {
  clearSessionCookie(res);

  return res.json({
    success: true,
    message: "You have been logged out.",
  });
}
