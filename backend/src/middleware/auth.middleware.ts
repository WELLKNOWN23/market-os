
import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { prisma } from "../config/prisma";

export interface AuthPayload {
  userId: string;
  role: "USER" | "DEVELOPER_ADMIN";
}

interface MarketOSTokenPayload extends JwtPayload {
  userId: string;
  role: "USER" | "DEVELOPER_ADMIN";
  tokenVersion?: number;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

const COOKIE_NAME = "marketos_token";

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }

  return secret;
}

function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
  });
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const token = req.cookies?.[COOKIE_NAME];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const decoded = jwt.verify(
      token,
      getJwtSecret()
    ) as MarketOSTokenPayload | string;

    if (
      typeof decoded === "string" ||
      typeof decoded.userId !== "string"
    ) {
      clearSessionCookie(res);

      return res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        role: true,
        isActive: true,
        tokenVersion: true,
      },
    });

    if (!user || !user.isActive) {
      clearSessionCookie(res);

      return res.status(401).json({
        success: false,
        message: "Your account is inactive or no longer exists.",
      });
    }

    // Old tokens without tokenVersion are treated as version 0.
    const tokenVersion = decoded.tokenVersion ?? 0;

    if (
      !Number.isInteger(tokenVersion) ||
      tokenVersion !== user.tokenVersion
    ) {
      clearSessionCookie(res);

      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please sign in again.",
      });
    }

    req.auth = {
      userId: user.id,
      role: user.role,
    };

    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      clearSessionCookie(res);

      return res.status(401).json({
        success: false,
        message: "Your session is invalid or has expired.",
      });
    }

    console.error("Authentication error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify your session.",
    });
  }
}

export function requireDeveloperAdmin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.auth || req.auth.role !== "DEVELOPER_ADMIN") {
    return res.status(403).json({
      success: false,
      message: "Developer Admin access only.",
    });
  }

  return next();
}

