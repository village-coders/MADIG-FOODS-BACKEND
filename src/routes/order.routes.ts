import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import { Order } from "../models/Order.js";
import { requireAdminAuth } from "../middleware/auth.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import { updateFulfillmentSchema } from "../validators/schemas.js";
import { logAdminActivity } from "../services/activity.service.js";
import { sendPushToCustomer } from "../services/push.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

// Admin: List all orders + summary stats
router.get(
  "/",
  requireAdminAuth,
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orders = await Order.find().sort({ createdAt: -1 }).limit(200);
      const paidOrders = orders.filter((o) => o.paymentStatus === "paid");
      const totalRevenue = Number(
        paidOrders.reduce((sum, o) => sum + o.totalAmount, 0).toFixed(2)
      );

      res.json({
        success: true,
        orders,
        summary: {
          totalOrders: orders.length,
          paidOrders: paidOrders.length,
          totalRevenue,
          salesLinkOrders: paidOrders.filter((o) => o.source === "sales_link").length,
          storefrontOrders: paidOrders.filter((o) => o.source === "storefront").length,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Receipt lookup by orderNumber (requires matching email for privacy)
router.get("/:orderNumber", async (req, res: Response, next: NextFunction) => {
  try {
    const orderNumber = String(req.params.orderNumber ?? "").trim();
    const email = String(req.query.email ?? "").trim().toLowerCase();
    if (!email) {
      throw new AppError("Customer email is required to view this receipt", 400);
    }

    const order = await Order.findOne({ orderNumber, customerEmail: email });
    if (!order) {
      throw new AppError("Order not found", 404);
    }
    res.json({
      success: true,
      order,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: Update fulfillment status with staff attribution & customer push notification
router.patch(
  "/:id/fulfillment",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid order ID", 400);
      }

      const { fulfillmentStatus } = updateFulfillmentSchema.parse(req.body);
      const order = await Order.findById(id);

      if (!order) {
        throw new AppError("Order not found", 404);
      }

      const previousStatus = order.fulfillmentStatus;
      const actorName = req.user?.name ?? "Admin";
      const actorId = req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : undefined;

      order.fulfillmentStatus = fulfillmentStatus;
      order.lastUpdatedByName = actorName;
      order.lastUpdatedById = actorId;
      order.lastUpdatedAt = new Date();
      order.fulfillmentHistory.unshift({
        previousStatus,
        newStatus: fulfillmentStatus,
        updatedByName: actorName,
        updatedById: actorId,
        createdAt: new Date(),
      });
      await order.save();

      await logAdminActivity({
        actorId: req.user?.id,
        actorName,
        action: "order_status_updated",
        summary: `Changed order ${order.orderNumber} status from ${previousStatus} to ${fulfillmentStatus}`,
        entityType: "order",
        entityId: order._id.toString(),
      });

      const statusLabel =
        fulfillmentStatus.charAt(0).toUpperCase() + fulfillmentStatus.slice(1);
      void sendPushToCustomer(order.customerEmail, {
        title: `Order ${order.orderNumber} — ${statusLabel}`,
        body: `Your MADIG FOODS order is now ${fulfillmentStatus}. Tap to track your order.`,
        url: "/account",
        tag: `order-${order.orderNumber}`,
      });

      res.json({
        success: true,
        order,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
