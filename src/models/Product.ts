import mongoose, { Schema, type Document, type Model } from "mongoose";
import {
  formatProductQuantity,
  type ProductType,
  type QuantityUpdateSource,
} from "../types/index.js";

export interface IQuantityHistoryEntry {
  previousQuantity: number;
  newQuantity: number;
  delta: number;
  updatedByName: string;
  updatedById?: mongoose.Types.ObjectId;
  source: QuantityUpdateSource;
  note?: string;
  createdAt: Date;
}

export interface IProduct extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description: string;
  category: string;
  sku: string;
  shipmentBatch: string;
  price: number;
  imageUrl: string;
  type: ProductType;
  quantity: number;
  unitsPerPack?: number;
  isActive: boolean;
  createdById?: mongoose.Types.ObjectId;
  createdByName: string;
  lastUpdatedById?: mongoose.Types.ObjectId;
  lastUpdatedByName: string;
  lastUpdatedAt: Date;
  quantityHistory: IQuantityHistoryEntry[];
  formattedQuantity: string;
  createdAt: Date;
  updatedAt: Date;
}

const quantityHistorySchema = new Schema<IQuantityHistoryEntry>(
  {
    previousQuantity: { type: Number, required: true },
    newQuantity: { type: Number, required: true },
    delta: { type: Number, required: true },
    updatedByName: { type: String, required: true, trim: true },
    updatedById: { type: Schema.Types.ObjectId, ref: "User" },
    source: {
      type: String,
      enum: ["initial_shipment", "admin_edit", "storefront_sale", "sales_link_sale"],
      default: "admin_edit",
    },
    note: { type: String, trim: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const productSchema = new Schema<IProduct>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1200,
    },
    category: {
      type: String,
      default: "Pantry & Staples",
      trim: true,
    },
    sku: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    shipmentBatch: {
      type: String,
      default: "SHP-2026-001",
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0.01,
    },
    imageUrl: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ["wholesale", "retail"],
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    unitsPerPack: {
      type: Number,
      min: 1,
    },
    isActive: {
      type: Boolean,
      default: true,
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
    lastUpdatedById: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    lastUpdatedByName: {
      type: String,
      required: true,
      trim: true,
    },
    lastUpdatedAt: {
      type: Date,
      default: Date.now,
    },
    quantityHistory: {
      type: [quantityHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

productSchema.virtual("formattedQuantity").get(function (this: IProduct) {
  return formatProductQuantity(this.quantity, this.type);
});

productSchema.index({ type: 1, isActive: 1 });
productSchema.index({ name: "text", description: "text", category: "text", shipmentBatch: "text" });

export const Product: Model<IProduct> =
  mongoose.models.Product ?? mongoose.model<IProduct>("Product", productSchema);
