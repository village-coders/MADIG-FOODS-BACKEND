import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import { nanoid } from "nanoid";
import { SalesLink } from "../models/SalesLink.js";
import { Product } from "../models/Product.js";
import { requireAdminAuth } from "../middleware/auth.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import { createSalesLinkSchema } from "../validators/schemas.js";
import { env } from "../config/env.js";
import { logAdminActivity } from "../services/activity.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

// Admin: Generate a direct customer sales link for a specific product
router.post(
  "/",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = createSalesLinkSchema.parse(req.body);
      if (!mongoose.isValidObjectId(data.productId)) {
        throw new AppError("Invalid product ID", 400);
      }

      const product = await Product.findById(data.productId);
      if (!product) {
        throw new AppError("Product not found", 404);
      }

      const token = nanoid(10);
      const salesLink = await SalesLink.create({
        token,
        productId: product._id,
        createdById: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : undefined,
        createdByName: req.user?.name ?? "Admin",
        customPrice: data.customPrice,
        maxQuantity: data.maxQuantity,
        note: data.note?.trim() || undefined,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : undefined,
        isActive: true,
      });

      const populated = await SalesLink.findById(salesLink._id).populate("productId");

      await logAdminActivity({
        actorId: req.user?.id,
        actorName: req.user?.name ?? "Admin",
        action: "sales_link_created",
        summary: `Generated direct sales link for "${product.name}"`,
        entityType: "sales_link",
        entityId: salesLink._id.toString(),
      });

      res.status(201).json({
        success: true,
        salesLink: populated,
        shareUrl: `${env.FRONTEND_URL.replace(/\/$/, "")}/pay/${token}`,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: List all sales links
router.get(
  "/",
  requireAdminAuth,
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const links = await SalesLink.find()
        .populate("productId")
        .sort({ createdAt: -1 });

      const baseUrl = env.FRONTEND_URL.replace(/\/$/, "");

      res.json({
        success: true,
        salesLinks: links.map((link) => ({
          ...link.toObject(),
          shareUrl: `${baseUrl}/pay/${link.token}`,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Toggle sales link active state
router.patch(
  "/:id/toggle",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid sales link ID", 400);
      }

      const link = await SalesLink.findById(id);
      if (!link) {
        throw new AppError("Sales link not found", 404);
      }

      link.isActive = !link.isActive;
      link.lastUpdatedByName = req.user?.name ?? "Admin";
      link.lastUpdatedAt = new Date();
      await link.save();

      await logAdminActivity({
        actorId: req.user?.id,
        actorName: req.user?.name ?? "Admin",
        action: "sales_link_toggled",
        summary: `${link.isActive ? "Activated" : "Paused"} sales link /pay/${link.token}`,
        entityType: "sales_link",
        entityId: link._id.toString(),
      });

      res.json({
        success: true,
        salesLink: link,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Delete a sales link
router.delete(
  "/:id",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid sales link ID", 400);
      }

      const deleted = await SalesLink.findByIdAndDelete(id);
      if (!deleted) {
        throw new AppError("Sales link not found", 404);
      }

      res.json({
        success: true,
        message: "Sales link deleted",
      });
    } catch (err) {
      next(err);
    }
  }
);

// PUBLIC (No login): Resolve a customer sales link
router.get("/public/:token", async (req, res: Response, next: NextFunction) => {
  try {
    const token = String(req.params.token ?? "").trim();
    const link = await SalesLink.findOne({ token }).populate("productId");

    if (!link) {
      throw new AppError("This sales link does not exist or has been removed", 404);
    }

    if (!link.isActive) {
      throw new AppError("This sales link is no longer active", 410);
    }

    if (link.expiresAt && link.expiresAt.getTime() < Date.now()) {
      throw new AppError("This sales link has expired", 410);
    }

    const product = await Product.findById(link.productId);
    if (!product || !product.isActive) {
      throw new AppError("The product for this sales link is currently unavailable", 404);
    }

    // Increment view counter asynchronously
    await SalesLink.updateOne({ _id: link._id }, { $inc: { viewsCount: 1 } });

    const effectivePrice = link.customPrice ?? product.price;
    const maxOrderableQuantity = link.maxQuantity
      ? Math.min(link.maxQuantity, product.quantity)
      : product.quantity;

    res.json({
      success: true,
      salesLink: {
        id: link._id.toString(),
        token: link.token,
        note: link.note,
        customPrice: link.customPrice,
        maxQuantity: link.maxQuantity,
        expiresAt: link.expiresAt,
        createdByName: link.createdByName,
      },
      product: {
        id: product._id.toString(),
        name: product.name,
        description: product.description,
        category: product.category,
        sku: product.sku,
        imageUrl: product.imageUrl,
        type: product.type,
        price: effectivePrice,
        originalPrice: product.price,
        quantity: product.quantity,
        formattedQuantity: product.formattedQuantity,
        unitsPerPack: product.unitsPerPack,
        maxOrderableQuantity,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
