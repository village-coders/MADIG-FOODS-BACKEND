import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IPushSubscription extends Document {
  _id: mongoose.Types.ObjectId;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  audience: "customer" | "admin";
  customerEmail?: string;
  customerId?: mongoose.Types.ObjectId;
  adminUserId?: mongoose.Types.ObjectId;
  adminName?: string;
  userAgent?: string;
  createdAt: Date;
  updatedAt: Date;
}

const pushSubscriptionSchema = new Schema<IPushSubscription>(
  {
    endpoint: { type: String, required: true, unique: true, index: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    audience: {
      type: String,
      enum: ["customer", "admin"],
      required: true,
      index: true,
    },
    customerEmail: { type: String, lowercase: true, trim: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer" },
    adminUserId: { type: Schema.Types.ObjectId, ref: "User" },
    adminName: { type: String, trim: true },
    userAgent: { type: String, trim: true },
  },
  { timestamps: true }
);

export const PushSubscription: Model<IPushSubscription> =
  mongoose.models.PushSubscription ??
  mongoose.model<IPushSubscription>("PushSubscription", pushSubscriptionSchema);
