
import type { Request, Response } from "express";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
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
import { access, mkdir, rename, unlink } from "node:fs/promises";
import path from "node:path";

const COOKIE_NAME = "marketos_token";
const REGISTRATION_COOKIE = "marketos_registration";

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

type RegistrationPayload = {
  fullName: string;
  email: string;
  passwordHash: string;
  businessName: string;
  businessType: string;
  phone: string;
  address: string;
  logoFilename: string | null;
  invitationKeyId: string;
  codeHash: string;
  expiresAt: number;
  lastSentAt: number | null;
  attempts: number;
};

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or too short.");
  }

  return secret;
}

function getRegistrationEncryptionKey(): Buffer {
  return createHash("sha256")
    .update(`marketos-registration:${getJwtSecret()}`)
    .digest();
}

function encryptRegistration(payload: RegistrationPayload): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    getRegistrationEncryptionKey(),
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);

  const tag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

function decryptRegistration(
  value: unknown
): RegistrationPayload | null {
  if (typeof value !== "string") return null;

  try {
    const parts = value.split(".");
    if (parts.length !== 3) return null;

    const [ivValue, tagValue, encryptedValue] = parts;

    const decipher = createDecipheriv(
      "aes-256-gcm",
      getRegistrationEncryptionKey(),
      Buffer.from(ivValue, "base64url")
    );

    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encryptedValue, "base64url")),
      decipher.final(),
    ]);

    const payload = JSON.parse(
      decrypted.toString("utf8")
    ) as RegistrationPayload;

    if (
      typeof payload.email !== "string" ||
      typeof payload.fullName !== "string" ||
      typeof payload.passwordHash !== "string" ||
      typeof payload.invitationKeyId !== "string" ||
      typeof payload.codeHash !== "string" ||
      typeof payload.expiresAt !== "number" ||
      typeof payload.attempts !== "number"
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function setRegistrationCookie(
  res: Response,
  payload: RegistrationPayload
) {
  const remaining = Math.max(0, payload.expiresAt - Date.now());

  res.cookie(
    REGISTRATION_COOKIE,
    encryptRegistration(payload),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite:
        process.env.NODE_ENV === "production" ? "none" : "lax",
      maxAge: remaining,
      path: "/",
    }
  );
}

function clearRegistrationCookie(res: Response) {
  res.clearCookie(REGISTRATION_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite:
      process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
  });
}

function getRegistrationCookie(req: Request): RegistrationPayload | null {
  return decryptRegistration(req.cookies?.[REGISTRATION_COOKIE]);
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
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    maxAge: SESSION_DURATION,
    path: "/",
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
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
        message: "We could not send the verification email. Please try again.",
      };
  }
}

function getLogoDirectories() {
  return {
    pending: path.join(
      process.cwd(),
      "uploads",
      "pending-business-logos"
    ),
    permanent: path.join(
      process.cwd(),
      "uploads",
      "business-logos"
    ),
  };
}

async function removePendingLogo(filename: string | null) {
  if (!filename || path.basename(filename) !== filename) return;

  const { pending } = getLogoDirectories();

  try {
    await unlink(path.join(pending, filename));
  } catch {
    // The file may already have been removed.
  }
}

async function moveLogoAfterVerification(
  filename: string | null,
  businessId: string
): Promise<boolean> {
  if (!filename) return true;

  if (
    path.basename(filename) !== filename ||
    !/^[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(filename)
  ) {
    return false;
  }

  const { pending, permanent } = getLogoDirectories();
  const source = path.join(pending, filename);
  const destination = path.join(permanent, filename);

  try {
    await mkdir(permanent, { recursive: true });

    try {
      await access(destination);
    } catch {
      try {
        await rename(source, destination);
      } catch (error) {
        try {
          await access(destination);
        } catch {
          throw error;
        }
      }
    }

    await prisma.business.update({
      where: { id: businessId },
      data: { logoUrl: `/uploads/business-logos/${filename}` },
    });

    return true;
  } catch (error) {
    console.error("Business logo finalization failed:", error);
    return false;
  }
}
// REGISTER: NO DATABASE ACCOUNT OR PENDING REGISTRATION IS CREATED.
export async function register(req: Request, res: Response) {
  const uploadedFilename = req.file?.filename ?? null;

  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      await removePendingLogo(uploadedFilename);

      return res.status(400).json({
        success: false,
        message: "Please check your registration details.",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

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

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existingUser) {
      await removePendingLogo(uploadedFilename);

      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    const keyHashes = keyHashCandidates(invitationKey);

    const key = await prisma.invitationKey.findFirst({
      where: {
        keyHash: { in: keyHashes },
      },
    });

    const now = new Date();

    if (!key) {
      await removePendingLogo(uploadedFilename);

      return res.status(409).json({
        success: false,
        message: "This invitation key is invalid.",
      });
    }

    if (
      key.redeemedAt ||
      key.redeemedById ||
      key.revokedAt ||
      (key.expiresAt && key.expiresAt <= now)
    ) {
      await removePendingLogo(uploadedFilename);

      return res.status(409).json({
        success: false,
        message:
          "This invitation key has expired, been used, or been revoked.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const code = generateVerificationCode();

    const payload: RegistrationPayload = {
      fullName,
      email: normalizedEmail,
      passwordHash,
      businessName,
      businessType,
      phone,
      address,
      logoFilename: uploadedFilename,
      invitationKeyId: key.id,
      codeHash: hashVerificationCode(normalizedEmail, code),
      expiresAt: now.getTime() + CODE_DURATION,
      lastSentAt: null,
      attempts: 0,
    };

    setRegistrationCookie(res, payload);

    let emailSent = false;

    try {
      await sendVerificationEmail(normalizedEmail, fullName, code);
      emailSent = true;
      payload.lastSentAt = Date.now();
      setRegistrationCookie(res, payload);
    } catch (emailError) {
      console.error("Registration email delivery failed:", emailError);
    }

    return res.status(201).json({
      success: true,
      verificationRequired: true,
      emailSent,
      message: emailSent
        ? "A six-digit verification code has been sent. Your account will be created after verification."
        : "Your registration details are temporarily saved securely. We could not deliver the code, so please try Resend code.",
      user: {
        fullName,
        email: normalizedEmail,
      },
    });
  } catch (error) {
    await removePendingLogo(uploadedFilename);
    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to start registration. Please try again.",
    });
  }
}

// VERIFY EMAIL: CREATE USER, BUSINESS AND MEMBERSHIP ONLY AFTER VERIFICATION.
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

    const registration = getRegistrationCookie(req);

    if (registration && registration.email === email) {
      if (registration.expiresAt <= now.getTime()) {
        clearRegistrationCookie(res);
        await removePendingLogo(registration.logoFilename);

        return res.status(400).json({
          success: false,
          message: "Your registration has expired. Please start again.",
        });
      }

      if (registration.attempts >= MAX_CODE_ATTEMPTS) {
        return res.status(429).json({
          success: false,
          message: "Too many incorrect attempts. Please start registration again.",
        });
      }

      if (!safeCompare(codeHash, registration.codeHash)) {
        registration.attempts += 1;
        setRegistrationCookie(res, registration);

        return res.status(400).json({
          success: false,
          message: "Incorrect verification code.",
        });
      }

      const existingUser = await prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          emailVerified: true,
          redeemedKey: { select: { id: true } },
          businessMemberships: {
            where: { role: "OWNER" },
            select: {
              business: { select: { id: true, name: true } },
            },
          },
        },
      });

      if (existingUser) {
        const recoveredBusiness =
          existingUser.emailVerified &&
          existingUser.redeemedKey?.id === registration.invitationKeyId
            ? existingUser.businessMemberships.find(
                (membership) =>
                  membership.business.name === registration.businessName
              )?.business
            : undefined;

        if (!recoveredBusiness) {
          throw new Error("EMAIL_ALREADY_REGISTERED");
        }

        const logoFinalized = await moveLogoAfterVerification(
          registration.logoFilename,
          recoveredBusiness.id
        );

        if (!logoFinalized) {
          return res.status(503).json({
            success: false,
            message:
              "Your account was created, but logo setup is still pending. Please retry verification.",
          });
        }

        clearRegistrationCookie(res);

        return res.json({
          success: true,
          message:
            "Email verified successfully. Your account has been created. You can now sign in.",
        });
      }

      const result = await prisma.$transaction(async (tx) => {
        const existingUser = await tx.user.findUnique({
          where: { email },
          select: { id: true },
        });

        if (existingUser) {
          throw new Error("EMAIL_ALREADY_REGISTERED");
        }

        const transactionTime = new Date();

        const key = await tx.invitationKey.findUnique({
          where: { id: registration.invitationKeyId },
        });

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
            fullName: registration.fullName,
            email: registration.email,
            passwordHash: registration.passwordHash,
            role: "USER",
            isActive: true,
            emailVerified: true,
            tokenVersion: 0,
          },
        });

        const business = await tx.business.create({
          data: {
            name: registration.businessName,
            businessType: registration.businessType,
            phone: registration.phone,
            address: registration.address,
            logoUrl: null,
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

        return {
          businessId: business.id,
        };
      });

      const logoFinalized = await moveLogoAfterVerification(
        registration.logoFilename,
        result.businessId
      );

      if (!logoFinalized) {
        return res.status(503).json({
          success: false,
          message:
            "Your account was created, but logo setup is still pending. Please retry verification.",
        });
      }

      clearRegistrationCookie(res);
      return res.json({
        success: true,
        message:
          "Email verified successfully. Your account has been created. You can now sign in.",
      });
    }

    // Preserve verification for existing users created before this flow.
    const legacyUser = await prisma.user.findUnique({
      where: { email },
    });

    if (!legacyUser) {
      return res.status(400).json({
        success: false,
        message: "Invalid verification request. Please start registration again.",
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
      !safeCompare(codeHash, legacyUser.emailVerificationCodeHash)
    ) {
      await prisma.user.updateMany({
        where: {
          id: legacyUser.id,
          emailVerified: false,
          emailVerificationAttempts: { lt: MAX_CODE_ATTEMPTS },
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
        emailVerificationAttempts: { lt: MAX_CODE_ATTEMPTS },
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
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "INVITATION_KEY_UNAVAILABLE") {
        const registration = getRegistrationCookie(req);
        clearRegistrationCookie(res);
        await removePendingLogo(registration?.logoFilename ?? null);

        return res.status(409).json({
          success: false,
          message:
            "Your invitation key is no longer available. Please contact support.",
        });
      }

      if (error.message === "EMAIL_ALREADY_REGISTERED") {
        clearRegistrationCookie(res);

        return res.status(409).json({
          success: false,
          message: "An account with this email already exists.",
        });
      }
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      clearRegistrationCookie(res);

      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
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
    const registration = getRegistrationCookie(req);

    if (registration && registration.email === email) {
      const now = Date.now();

      if (registration.expiresAt <= now) {
        clearRegistrationCookie(res);
        await removePendingLogo(registration.logoFilename);

        return res.status(400).json({
          success: false,
          message: "Your registration has expired. Please start again.",
        });
      }

      if (
        registration.lastSentAt &&
        now - registration.lastSentAt < RESEND_INTERVAL
      ) {
        const waitSeconds = Math.ceil(
          (RESEND_INTERVAL - (now - registration.lastSentAt)) / 1000
        );

        return res.status(429).json({
          success: false,
          message: `Please wait ${waitSeconds} seconds before requesting another code.`,
        });
      }

      const code = generateVerificationCode();

      try {
        await sendVerificationEmail(
          email,
          registration.fullName,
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

      registration.codeHash = hashVerificationCode(email, code);
      registration.expiresAt = now + CODE_DURATION;
      registration.lastSentAt = now;
      registration.attempts = 0;

      setRegistrationCookie(res, registration);

      return res.json({
        success: true,
        message: "A new verification code has been sent to your email.",
      });
    }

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
      await sendVerificationEmail(email, legacyUser.fullName, code);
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

