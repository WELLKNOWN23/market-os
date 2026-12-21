
import { Router } from "express";
import type { Request, Response } from "express";

import {
  createInvitationKey,
  listInvitationKeys,
  revokeInvitationKey,
  logoutAllUsers,
} from "../controllers/admin.controller";

import {
  authenticate,
  requireDeveloperAdmin,
} from "../middleware/auth.middleware";

const adminRouter = Router();

// Protect every route below with Developer Admin authentication.
adminRouter.use(authenticate);
adminRouter.use(requireDeveloperAdmin);

adminRouter.get("/status", (_req: Request, res: Response) => {
  return res.status(200).json({
    success: true,
    message: "Developer Admin access verified.",
    role: "DEVELOPER_ADMIN",
  });
});

adminRouter.post("/keys", createInvitationKey);
adminRouter.get("/keys", listInvitationKeys);
adminRouter.delete("/keys/:id", revokeInvitationKey);

// Force all normal users to log out.
adminRouter.post("/users/logout-all", logoutAllUsers);

export default adminRouter;
