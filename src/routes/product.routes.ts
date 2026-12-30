import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import { nanoid } from "nanoid";
import { Product } from "../models/Product.js";
import { requireAdminAuth } from "../middleware/auth.middleware.js";
import { productImageUpload } from "../middleware/upload.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import {
  adjustQuantitySchema,
  createProductSchema,
  updateProductSchema,
} from "../validators/schemas.js";
import { logAdminActivity } from "../services/activity.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

function resolveUploadedImageUrl(req: AuthenticatedRequest): string | undefined {
  if (!req.file) return undefined;
  if (req.file.buffer) {
    const base64 = req.file.buffer.toString("base64");
    return `data:${req.file.mimetype};base64,${base64}`;
  }
  const protocol = req.protocol;
  const host = req.get("host");
  return `${protocol}://${host}/uploads/${req.file.filename}`;
}

// Public & Admin product list
router.get("/", async (req, res: Response, next: NextFunction) => {
  try {
    const { type, category, search, inStockOnly, includeInactive } = req.query;
    const filter: Record<string, unknown> = {};

    if (includeInactive !== "true") {
      filter.isActive = true;
    }

    if (type === "wholesale" || type === "retail") {
      filter.type = type;
    }

    if (typeof category === "string" && category.trim() && category !== "all") {
      filter.category = category.trim();
    }

    if (inStockOnly === "true") {
      filter.quantity = { $gt: 0 };
    }

    if (typeof search === "string" && search.trim()) {
      const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { name: regex },
        { description: regex },
        { category: regex },
        { sku: regex },
        { shipmentBatch: regex },
      ];
    }

    const products = await Product.find(filter).sort({ createdAt: -1 });
    const categories = await Product.distinct("category", { isActive: true });

    res.json({
      success: true,
      products,
      categories,
    });
  } catch (err) {
    next(err);
  }
});

// Single product with full quantity audit history
router.get("/:id", async (req, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id ?? "";
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid product ID", 400);
    }

    const product = await Product.findById(id);
    if (!product) {
      throw new AppError("Product not found", 404);
    }

    res.json({
      success: true,
      product,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: Record new shipped product
router.post(
  "/",
  requireAdminAuth,
  productImageUpload.single("image"),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = createProductSchema.parse(req.body);
      const uploadedUrl = resolveUploadedImageUrl(req);
      const finalImageUrl =
        uploadedUrl ||
        data.imageUrl?.trim() ||
        "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=80";

      const sku =
        data.sku?.trim().toUpperCase() ||
        `MF-${data.type === "wholesale" ? "WS" : "RT"}-${nanoid(5).toUpperCase()}`;

      const actorName = req.user?.name ?? "Admin";
      const actorId = req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : undefined;

      const product = await Product.create({
        name: data.name,
        description: data.description,
        category: data.category,
        sku,
        shipmentBatch: data.shipmentBatch,
        price: data.price,
        imageUrl: finalImageUrl,
        type: data.type,
        quantity: data.quantity,
        unitsPerPack: data.type === "wholesale" ? data.unitsPerPack : undefined,
        createdById: actorId,
        createdByName: actorName,
        lastUpdatedById: actorId,
        lastUpdatedByName: actorName,
        lastUpdatedAt: new Date(),
        quantityHistory: [
          {
            previousQuantity: 0,
            newQuantity: data.quantity,
            delta: data.quantity,
            updatedByName: actorName,
            updatedById: actorId,
            source: "initial_shipment",
            note: data.note || `Recorded shipment batch ${data.shipmentBatch}`,
            createdAt: new Date(),
          },
        ],
      });

      await logAdminActivity({
        actorId: req.user?.id,
        actorName,
        action: "product_created",
        summary: `Recorded shipment "${product.name}" (${product.formattedQuantity})`,
        entityType: "product",
        entityId: product._id.toString(),
      });

      res.status(201).json({
        success: true,
        product,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Edit product details (and track editor name if quantity changed)
router.patch(
  "/:id",
  requireAdminAuth,
  productImageUpload.single("image"),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid product ID", 400);
      }

      const product = await Product.findById(id);
      if (!product) {
        throw new AppError("Product not found", 404);
      }

      const data = updateProductSchema.parse(req.body);
      const uploadedUrl = resolveUploadedImageUrl(req);

      const actorName = req.user?.name ?? "Admin";
      const actorId = req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : undefined;

      if (data.name !== undefined) product.name = data.name;
      if (data.description !== undefined) product.description = data.description;
      if (data.category !== undefined) product.category = data.category;
      if (data.shipmentBatch !== undefined) product.shipmentBatch = data.shipmentBatch;
      if (data.price !== undefined) product.price = data.price;
      if (data.type !== undefined) product.type = data.type;
      if (data.unitsPerPack !== undefined) {
        product.unitsPerPack = product.type === "wholesale" ? data.unitsPerPack : undefined;
      }
      if (data.isActive !== undefined) product.isActive = data.isActive;
      if (uploadedUrl) {
        product.imageUrl = uploadedUrl;
      } else if (data.imageUrl && data.imageUrl.trim()) {
        product.imageUrl = data.imageUrl.trim();
      }

      if (data.quantity !== undefined && data.quantity !== product.quantity) {
        const prevQty = product.quantity;
        const delta = data.quantity - prevQty;
        product.quantity = data.quantity;
        product.quantityHistory.unshift({
          previousQuantity: prevQty,
          newQuantity: data.quantity,
          delta,
          updatedByName: actorName,
          updatedById: actorId,
          source: "admin_edit",
          note:
            data.note ||
            (delta < 0
              ? `Sold ${Math.abs(delta)} ${product.type === "wholesale" ? "pack(s)" : "unit(s)"}`
              : `Restocked ${delta} ${product.type === "wholesale" ? "pack(s)" : "unit(s)"}`),
          createdAt: new Date(),
        });
      }

      product.lastUpdatedByName = actorName;
      product.lastUpdatedById = actorId;
      product.lastUpdatedAt = new Date();

      await product.save();

      await logAdminActivity({
        actorId: req.user?.id,
        actorName,
        action: "product_updated",
        summary: `Edited product "${product.name}"`,
        entityType: "product",
        entityId: product._id.toString(),
      });

      res.json({
        success: true,
        product,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Dedicated fast quantity adjustment endpoint with audit trail
router.patch(
  "/:id/quantity",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid product ID", 400);
      }

      const product = await Product.findById(id);
      if (!product) {
        throw new AppError("Product not found", 404);
      }

      const { mode, amount, note } = adjustQuantitySchema.parse(req.body);
      const prevQty = product.quantity;
      let newQty = prevQty;

      if (mode === "set") {
        newQty = amount;
      } else if (mode === "increment") {
        newQty = prevQty + amount;
      } else if (mode === "decrement") {
        newQty = Math.max(0, prevQty - amount);
      }

      const delta = newQty - prevQty;
      const actorName = req.user?.name ?? "Admin";
      const actorId = req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : undefined;

      product.quantity = newQty;
      product.lastUpdatedByName = actorName;
      product.lastUpdatedById = actorId;
      product.lastUpdatedAt = new Date();

      const unitLabel = product.type === "wholesale" ? "pack(s)" : "unit(s)";
      product.quantityHistory.unshift({
        previousQuantity: prevQty,
        newQuantity: newQty,
        delta,
        updatedByName: actorName,
        updatedById: actorId,
        source: "admin_edit",
        note:
          note?.trim() ||
          (delta < 0
            ? `Sold ${Math.abs(delta)} ${unitLabel}`
            : delta > 0
              ? `Added ${delta} ${unitLabel}`
              : "Quantity confirmed"),
        createdAt: new Date(),
      });

      await product.save();

      await logAdminActivity({
        actorId: req.user?.id,
        actorName,
        action: "quantity_adjusted",
        summary: `Updated "${product.name}" stock (${prevQty} → ${newQty} ${unitLabel})`,
        entityType: "product",
        entityId: product._id.toString(),
      });

      res.json({
        success: true,
        product,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Delete product
router.delete(
  "/:id",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid product ID", 400);
      }

      const deleted = await Product.findByIdAndDelete(id);
      if (!deleted) {
        throw new AppError("Product not found", 404);
      }

      await logAdminActivity({
        actorId: req.user?.id,
        actorName: req.user?.name ?? "Admin",
        action: "product_deleted",
        summary: `Deleted product "${deleted.name}"`,
        entityType: "product",
        entityId: deleted._id.toString(),
      });

      res.json({
        success: true,
        message: "Product deleted successfully",
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
