import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { ProductType } from "../types/index.js";

export interface IOrderItem {
  productId: mongoose.Types.ObjectId;
  productName: string;
  productImage: string;
  type: ProductType;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface IFulfillmentHistoryEntry {
  previousStatus: "new" | "processing" | "shipped" | "delivered";
  newStatus: "new" | "processing" | "shipped" | "delivered";
  updatedByName: string;
  updatedById?: mongoose.Types.ObjectId;
  createdAt: Date;
}

export interface IOrder extends Document {
  _id: mongoose.Types.ObjectId;
  orderNumber: string;
  customerEmail: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  source: "storefront" | "sales_link";
  salesLinkToken?: string;
  items: IOrderItem[];
  subtotal: number;
  totalAmount: number;
  currency: string;
  paymentProvider: "paypal";
  paypalOrderId: string;
  paypalCaptureId?: string;
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
  fulfillmentStatus: "new" | "processing" | "shipped" | "delivered";
  lastUpdatedById?: mongoose.Types.ObjectId;
  lastUpdatedByName?: string;
  lastUpdatedAt?: Date;
  fulfillmentHistory: IFulfillmentHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const orderItemSchema = new Schema<IOrderItem>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    productImage: { type: String, required: true },
    type: { type: String, enum: ["wholesale", "retail"], required: true },
    unitPrice: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const orderSchema = new Schema<IOrder>(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    customerEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    customerName: { type: String, trim: true },
    customerPhone: { type: String, trim: true },
    deliveryAddress: { type: String, trim: true },
    source: {
      type: String,
      enum: ["storefront", "sales_link"],
      required: true,
    },
    salesLinkToken: { type: String, trim: true },
    items: {
      type: [orderItemSchema],
      required: true,
    },
    subtotal: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    currency: { type: String, default: "USD" },
    paymentProvider: { type: String, enum: ["paypal"], default: "paypal" },
    paypalOrderId: { type: String, required: true, index: true },
    paypalCaptureId: { type: String },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },
    fulfillmentStatus: {
      type: String,
      enum: ["new", "processing", "shipped", "delivered"],
      default: "new",
    },
    lastUpdatedById: { type: Schema.Types.ObjectId, ref: "User" },
    lastUpdatedByName: { type: String, trim: true },
    lastUpdatedAt: { type: Date },
    fulfillmentHistory: {
      type: [
        new Schema<IFulfillmentHistoryEntry>(
          {
            previousStatus: {
              type: String,
              enum: ["new", "processing", "shipped", "delivered"],
              required: true,
            },
            newStatus: {
              type: String,
              enum: ["new", "processing", "shipped", "delivered"],
              required: true,
            },
            updatedByName: { type: String, required: true, trim: true },
            updatedById: { type: Schema.Types.ObjectId, ref: "User" },
            createdAt: { type: Date, default: Date.now },
          },
          { _id: true }
        ),
      ],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export const Order: Model<IOrder> =
  mongoose.models.Order ?? mongoose.model<IOrder>("Order", orderSchema);
