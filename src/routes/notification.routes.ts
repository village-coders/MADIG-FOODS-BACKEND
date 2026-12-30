import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { PushSubscription } from "../models/PushSubscription.js";
import { requireAdminAuth } from "../middleware/auth.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import {
  getVapidPublicKey,
  sendPushToAdmins,
  sendPushToAllCustomers,
} from "../services/push.service.js";
import { logAdminActivity } from "../services/activity.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
  audience: z.enum(["customer", "admin"]),
  customerEmail: z.string().email().optional(),
  customerId: z.string().optional(),
  adminUserId: z.string().optional(),
  adminName: z.string().optional(),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

const broadcastSchema = z.object({
  target: z.enum(["customers", "admins", "all"]).default("customers"),
  title: z.string().trim().min(2, "Title is required").max(100),
  body: z.string().trim().min(2, "Message is required").max(260),
  url: z.string().trim().max(200).optional().default("/shop"),
});

// Public: Get VAPID public key for browser PushManager.subscribe()
router.get("/vapid-public-key", (_req, res: Response) => {
  res.json({
    success: true,
    publicKey: getVapidPublicKey(),
  });
});

// Subscribe device for Web Push (admin subscriptions require a valid admin JWT)
router.post("/subscribe", async (req, res: Response, next: NextFunction) => {
  try {
    const data = subscribeSchema.parse(req.body);
    const userAgent = String(req.headers["user-agent"] || "");

    let verifiedAdminId: mongoose.Types.ObjectId | undefined;
    let verifiedAdminName: string | undefined;

    if (data.audience === "admin") {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        throw new AppError("Admin authentication required for admin notifications", 401);
      }
      try {
        const decoded = jwt.verify(authHeader.slice(7).trim(), env.JWT_SECRET) as {
          sub?: string;
          name?: string;
          role?: string;
        };
        if (!decoded.sub || !decoded.role) {
          throw new Error("Not an admin token");
        }
        verifiedAdminId = mongoose.isValidObjectId(decoded.sub)
          ? new mongoose.Types.ObjectId(decoded.sub)
          : undefined;
        verifiedAdminName = decoded.name;
      } catch {
        throw new AppError("Invalid or expired admin session", 401);
      }
    }

    await PushSubscription.findOneAndUpdate(
      { endpoint: data.subscription.endpoint },
      {
        endpoint: data.subscription.endpoint,
        keys: data.subscription.keys,
        audience: data.audience,
        customerEmail:
          data.audience === "customer"
            ? data.customerEmail?.toLowerCase().trim()
            : undefined,
        customerId:
          data.audience === "customer" &&
          data.customerId &&
          mongoose.isValidObjectId(data.customerId)
            ? new mongoose.Types.ObjectId(data.customerId)
            : undefined,
        adminUserId: verifiedAdminId,
        adminName: verifiedAdminName,
        userAgent,
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ success: true, message: "Notifications enabled" });
  } catch (err) {
    next(err);
  }
});

// Unsubscribe device
router.post("/unsubscribe", async (req, res: Response, next: NextFunction) => {
  try {
    const { endpoint } = unsubscribeSchema.parse(req.body);
    await PushSubscription.deleteOne({ endpoint });
    res.json({ success: true, message: "Notifications disabled" });
  } catch (err) {
    next(err);
  }
});

// Admin: Subscriber counts
router.get(
  "/stats",
  requireAdminAuth,
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const [customerSubscribers, adminSubscribers] = await Promise.all([
        PushSubscription.countDocuments({ audience: "customer" }),
        PushSubscription.countDocuments({ audience: "admin" }),
      ]);
      res.json({
        success: true,
        customerSubscribers,
        adminSubscribers,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Send manual push broadcast to Customers, Admins, or All
router.post(
  "/broadcast",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = broadcastSchema.parse(req.body);
      let sent = 0;
      let failed = 0;
      let lastError: string | undefined;

      if (data.target === "customers" || data.target === "all") {
        const r = await sendPushToAllCustomers({
          title: data.title,
          body: data.body,
          url: data.url,
          tag: "madig-broadcast",
        });
        sent += r.sent;
        failed += r.failed;
        if (r.lastError) lastError = r.lastError;
      }

      if (data.target === "admins" || data.target === "all") {
        const r = await sendPushToAdmins({
          title: data.title,
          body: data.body,
          url: "/admin",
          tag: "madig-admin-broadcast",
        });
        sent += r.sent;
        failed += r.failed;
        if (r.lastError) lastError = r.lastError;
      }

      await logAdminActivity({
        actorId: req.user?.id,
        actorName: req.user?.name ?? "Admin",
        action: "notification_broadcast",
        summary: `Sent push notification "${data.title}" to ${data.target} (${sent} delivered)`,
        entityType: "notification",
      });

      const message =
        sent > 0
          ? `Delivered to ${sent} device(s)`
          : failed > 0
            ? `Failed to deliver (${lastError || "stale subscription cleared — re-enable alerts on your device"})`
            : `No subscribed devices found for "${data.target}". Tap "Enable Alerts" on a device first.`;

      res.json({
        success: true,
        sent,
        failed,
        message,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
