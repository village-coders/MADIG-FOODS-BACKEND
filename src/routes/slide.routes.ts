import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { HeroSlide } from "../models/HeroSlide.js";
import { requireAdminAuth } from "../middleware/auth.middleware.js";
import { productImageUpload } from "../middleware/upload.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import { logAdminActivity } from "../services/activity.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

const createSlideSchema = z.object({
  title: z.string().trim().min(1, "Slide title is required").max(120),
  badge: z.string().trim().max(40).optional().default("Featured"),
  imageUrl: z.string().trim().optional(),
  hideOverlay: z.preprocess(
    (v) => v === true || v === "true",
    z.boolean().optional().default(false)
  ),
  order: z.coerce.number().int().optional().default(0),
  isActive: z.preprocess(
    (v) => (v === undefined ? true : v === true || v === "true"),
    z.boolean().optional().default(true)
  ),
});

const updateSlideSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  badge: z.string().trim().max(40).optional(),
  imageUrl: z.string().trim().optional(),
  hideOverlay: z.preprocess(
    (v) => (v === undefined ? undefined : v === true || v === "true"),
    z.boolean().optional()
  ),
  order: z.coerce.number().int().optional(),
  isActive: z.preprocess(
    (v) => (v === undefined ? undefined : v === true || v === "true"),
    z.boolean().optional()
  ),
});

function resolveSlideImageUrl(req: AuthenticatedRequest): string | undefined {
  if (!req.file) return undefined;
  if (req.file.buffer) {
    const base64 = req.file.buffer.toString("base64");
    return `data:${req.file.mimetype};base64,${base64}`;
  }
  const protocol = req.protocol;
  const host = req.get("host");
  return `${protocol}://${host}/uploads/${req.file.filename}`;
}

// Public (or Admin with ?includeInactive=true)
router.get("/", async (req, res: Response, next: NextFunction) => {
  try {
    const includeInactive = req.query.includeInactive === "true";
    const filter = includeInactive ? {} : { isActive: true };
    const slides = await HeroSlide.find(filter).sort({ order: 1, createdAt: 1 });
    res.json({ success: true, slides });
  } catch (err) {
    next(err);
  }
});

// Admin: Create new landing slide
router.post(
  "/",
  requireAdminAuth,
  productImageUpload.single("image"),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = createSlideSchema.parse(req.body);
      const uploadedUrl = resolveSlideImageUrl(req);
      const imageUrl = uploadedUrl || data.imageUrl?.trim();
      if (!imageUrl) {
        throw new AppError("Please upload an image or provide an image URL", 400);
      }

      const actorName = req.user?.name ?? "Admin";
      const actorId = req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : undefined;

      const slide = await HeroSlide.create({
        title: data.title,
        badge: data.badge,
        imageUrl,
        hideOverlay: data.hideOverlay,
        order: data.order,
        isActive: data.isActive,
        createdById: actorId,
        createdByName: actorName,
        lastUpdatedById: actorId,
        lastUpdatedByName: actorName,
        lastUpdatedAt: new Date(),
      });

      await logAdminActivity({
        actorId: req.user?.id,
        actorName,
        action: "slide_created",
        summary: `Added landing slide "${slide.title}"`,
        entityType: "slide",
        entityId: slide._id.toString(),
      });

      res.status(201).json({ success: true, slide });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Update slide
router.patch(
  "/:id",
  requireAdminAuth,
  productImageUpload.single("image"),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid slide ID", 400);
      }

      const slide = await HeroSlide.findById(id);
      if (!slide) {
        throw new AppError("Slide not found", 404);
      }

      const data = updateSlideSchema.parse(req.body);
      const uploadedUrl = resolveSlideImageUrl(req);

      if (data.title !== undefined) slide.title = data.title;
      if (data.badge !== undefined) slide.badge = data.badge;
      if (data.hideOverlay !== undefined) slide.hideOverlay = data.hideOverlay;
      if (data.order !== undefined) slide.order = data.order;
      if (data.isActive !== undefined) slide.isActive = data.isActive;
      if (uploadedUrl) {
        slide.imageUrl = uploadedUrl;
      } else if (data.imageUrl && data.imageUrl.trim()) {
        slide.imageUrl = data.imageUrl.trim();
      }

      const actorName = req.user?.name ?? "Admin";
      slide.lastUpdatedByName = actorName;
      slide.lastUpdatedById = req.user?.id
        ? new mongoose.Types.ObjectId(req.user.id)
        : undefined;
      slide.lastUpdatedAt = new Date();
      await slide.save();

      await logAdminActivity({
        actorId: req.user?.id,
        actorName,
        action: "slide_updated",
        summary: `Updated landing slide "${slide.title}"`,
        entityType: "slide",
        entityId: slide._id.toString(),
      });

      res.json({ success: true, slide });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: Delete slide
router.delete(
  "/:id",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid slide ID", 400);
      }

      const deleted = await HeroSlide.findByIdAndDelete(id);
      if (!deleted) {
        throw new AppError("Slide not found", 404);
      }

      await logAdminActivity({
        actorId: req.user?.id,
        actorName: req.user?.name ?? "Admin",
        action: "slide_deleted",
        summary: `Deleted landing slide "${deleted.title}"`,
        entityType: "slide",
        entityId: deleted._id.toString(),
      });

      res.json({ success: true, message: "Slide deleted" });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
