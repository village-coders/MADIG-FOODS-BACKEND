import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ISalesLink extends Document {
  _id: mongoose.Types.ObjectId;
  token: string;
  productId: mongoose.Types.ObjectId;
  createdById?: mongoose.Types.ObjectId;
  createdByName: string;
  lastUpdatedByName?: string;
  lastUpdatedAt?: Date;
  customPrice?: number;
  maxQuantity?: number;
  note?: string;
  expiresAt?: Date;
  isActive: boolean;
  viewsCount: number;
  ordersCount: number;
  totalUnitsSold: number;
  createdAt: Date;
  updatedAt: Date;
}

const salesLinkSchema = new Schema<ISalesLink>(
  {
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    createdById: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    createdByName: {
      type: String,
      required: true,
      trim: true,
    },
    lastUpdatedByName: {
      type: String,
      trim: true,
    },
    lastUpdatedAt: {
      type: Date,
    },
    customPrice: {
      type: Number,
      min: 0.01,
    },
    maxQuantity: {
      type: Number,
      min: 1,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    expiresAt: {
      type: Date,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    viewsCount: {
      type: Number,
      default: 0,
    },
    ordersCount: {
      type: Number,
      default: 0,
    },
    totalUnitsSold: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

export const SalesLink: Model<ISalesLink> =
  mongoose.models.SalesLink ?? mongoose.model<ISalesLink>("SalesLink", salesLinkSchema);
