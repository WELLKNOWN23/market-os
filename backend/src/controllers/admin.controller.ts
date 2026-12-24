
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { generateInvitationKey, hashKey } from "../lib/keys";

const createKeySchema = z.object({
  label: z.string().trim().max(80).optional(),
  expiresInDays: z.number().int().min(1).max(365).nullable().default(30),
});

export async function createInvitationKey(req: Request, res: Response) {
  try {
    const adminId = req.auth?.userId;

    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const parsed = createKeySchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation key details.",
        errors: parsed.error.flatten(),
      });
    }

    const key = generateInvitationKey();

    const expiresAt = parsed.data.expiresInDays === null ? null : new Date(
      Date.now() + (parsed.data.expiresInDays ?? 30) * 86400000
    );

    const invitation = await prisma.invitationKey.create({
      data: {
        keyHash: hashKey(key),
        label: parsed.data.label || null,
        createdById: adminId,
        expiresAt,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Invitation key created.",
      invitation: {
        id: invitation.id,
        key,
        label: invitation.label,
        expiresAt: invitation.expiresAt,
      },
    });
  } catch (error) {
    console.error("Create invitation key error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create invitation key.",
    });
  }
}

export async function listInvitationKeys(req: Request, res: Response) {
  try {
    const adminId = req.auth?.userId;

    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const keys = await prisma.invitationKey.findMany({
      where: { createdById: adminId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        label: true,
        expiresAt: true,
        redeemedAt: true,
        revokedAt: true,
        createdAt: true,
        redeemedById: true,
      },
    });

    const now = new Date();

    return res.status(200).json({
      success: true,
      keys: keys.map((key) => ({
        ...key,
        status: key.revokedAt
          ? "REVOKED"
          : key.redeemedAt
            ? "USED"
            : key.expiresAt && key.expiresAt <= now
              ? "EXPIRED"
              : "AVAILABLE",
      })),
    });
  } catch (error) {
    console.error("List invitation keys error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load invitation keys.",
    });
  }
}

export async function revokeInvitationKey(req: Request, res: Response) {
  try {
    const adminId = req.auth?.userId;
    const keyId = req.params.id;
    const id = Array.isArray(keyId) ? keyId[0] : keyId;

    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Invitation key ID is required.",
      });
    }

    const key = await prisma.invitationKey.findFirst({
      where: { id, createdById: adminId },
    });

    if (!key) {
      return res.status(404).json({
        success: false,
        message: "Invitation key not found.",
      });
    }

    if (key.redeemedAt || key.revokedAt) {
      return res.status(400).json({
        success: false,
        message: key.redeemedAt
          ? "A used invitation key cannot be revoked."
          : "Invitation key is already revoked.",
      });
    }

    await prisma.invitationKey.update({
      where: { id },
      data: { revokedAt: new Date() },
    });

    return res.status(200).json({
      success: true,
      message: "Invitation key revoked.",
    });
  } catch (error) {
    console.error("Revoke invitation key error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to revoke invitation key.",
    });
  }
}

export async function logoutAllUsers(req: Request, res: Response) {
  try {
    if (!req.auth?.userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const result = await prisma.user.updateMany({
      where: { role: "USER" },
      data: { tokenVersion: { increment: 1 } },
    });

    return res.status(200).json({
      success: true,
      message:
        "All normal users have been logged out. Developer Admin sessions were preserved.",
      loggedOutUsers: result.count,
    });
  } catch (error) {
    console.error("Global logout error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to log out users.",
    });
  }
}

