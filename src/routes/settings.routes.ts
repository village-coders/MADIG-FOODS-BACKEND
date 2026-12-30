import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { StoreSettings } from "../models/StoreSettings.js";
import { requireAdminAuth } from "../middleware/auth.middleware.js";
import { logAdminActivity } from "../services/activity.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

const updateCurrencySchema = z.object({
  currency: z.enum(["GBP", "USD", "EUR", "CAD", "NGN"]),
});

// Public: Get current store currency (defaults to GBP — British Pounds)
router.get("/", async (_req, res: Response, next: NextFunction) => {
  try {
    const settings = await StoreSettings.findOne({ key: "global" }).lean();
    res.json({
      success: true,
      currency: settings?.currency || "GBP",
      updatedByName: settings?.updatedByName,
      updatedAt: settings?.updatedAt,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: Change store-wide currency
router.patch(
  "/currency",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { currency } = updateCurrencySchema.parse(req.body);
      const actorName = req.user?.name ?? "Admin";
      const actorId = req.user?.id
        ? new mongoose.Types.ObjectId(req.user.id)
        : undefined;

      const updated = await StoreSettings.findOneAndUpdate(
        { key: "global" },
        {
          $set: {
            currency,
            updatedByName: actorName,
            updatedById: actorId,
          },
          $setOnInsert: { key: "global" },
        },
        { upsert: true, new: true }
      );

      await logAdminActivity({
        actorId: req.user?.id,
        actorName,
        action: "currency_updated",
        summary: `Changed store currency to ${currency}`,
        entityType: "product",
      });

      res.json({
        success: true,
        currency: updated.currency,
        updatedByName: updated.updatedByName,
        updatedAt: updated.updatedAt,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
