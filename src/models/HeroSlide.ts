import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IHeroSlide extends Document {
  _id: mongoose.Types.ObjectId;
  title: string;
  badge: string;
  imageUrl: string;
  hideOverlay: boolean;
  order: number;
  isActive: boolean;
  createdById?: mongoose.Types.ObjectId;
  createdByName: string;
  lastUpdatedById?: mongoose.Types.ObjectId;
  lastUpdatedByName: string;
  lastUpdatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const heroSlideSchema = new Schema<IHeroSlide>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    badge: { type: String, default: "Featured", trim: true, maxlength: 40 },
    imageUrl: { type: String, required: true, trim: true },
    hideOverlay: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    createdById: { type: Schema.Types.ObjectId, ref: "User" },
    createdByName: { type: String, required: true, trim: true },
    lastUpdatedById: { type: Schema.Types.ObjectId, ref: "User" },
    lastUpdatedByName: { type: String, required: true, trim: true },
    lastUpdatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const HeroSlide: Model<IHeroSlide> =
  mongoose.models.HeroSlide ?? mongoose.model<IHeroSlide>("HeroSlide", heroSlideSchema);
