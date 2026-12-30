import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User } from "../models/User.js";
import { loginSchema, registerSchema } from "../validators/schemas.js";
import { requireAdminAuth, signAuthToken } from "../middleware/auth.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import { logAdminActivity } from "../services/activity.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

// Admin-only: Create a new staff/admin account from inside the Admin Portal
router.post(
  "/staff",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = registerSchema.parse(req.body);
      const existing = await User.findOne({ email: data.email });
      if (existing) {
        throw new AppError("An account with this email already exists", 409);
      }

      const passwordHash = await bcrypt.hash(data.password, 12);
      const user = await User.create({
        name: data.name,
        email: data.email,
        passwordHash,
        role: data.role,
      });

      await logAdminActivity({
        actorId: req.user?.id,
        actorName: req.user?.name ?? "Admin",
        action: "staff_created",
        summary: `Added new ${user.role} "${user.name}" (${user.email})`,
        entityType: "staff",
        entityId: user._id.toString(),
      });

      res.status(201).json({
        success: true,
        staff: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post("/login", async (req, res: Response, next: NextFunction) => {
  try {
    const data = loginSchema.parse(req.body);
    const identifier = data.email.trim();
    const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const user = await User.findOne({
      $or: [
        { email: identifier.toLowerCase() },
        { name: new RegExp(`^${escaped}$`, "i") },
      ],
    });
    if (!user) {
      throw new AppError("Invalid name/email or password", 401);
    }

    const isMatch = await bcrypt.compare(data.password, user.passwordHash);
    if (!isMatch) {
      throw new AppError("Invalid email or password", 401);
    }

    const token = signAuthToken({
      sub: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    });

    res.json({
      success: true,
      token,
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get(
  "/me",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.json({
      success: true,
      user: req.user,
    });
  }
);

router.get(
  "/staff",
  requireAdminAuth,
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const staff = await User.find()
        .select("name email role createdAt")
        .sort({ createdAt: -1 });
      res.json({
        success: true,
        staff: staff.map((s) => ({
          id: s._id.toString(),
          name: s.name,
          email: s.email,
          role: s.role,
          createdAt: s.createdAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/staff/:id",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid staff ID", 400);
      }
      if (req.user?.id === id) {
        throw new AppError("You cannot delete your own active admin account", 400);
      }

      const deleted = await User.findByIdAndDelete(id);
      if (!deleted) {
        throw new AppError("Staff member not found", 404);
      }

      await logAdminActivity({
        actorId: req.user?.id,
        actorName: req.user?.name ?? "Admin",
        action: "staff_deleted",
        summary: `Removed staff account "${deleted.name}" (${deleted.email})`,
        entityType: "staff",
        entityId: deleted._id.toString(),
      });

      res.json({ success: true, message: "Staff account removed" });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
