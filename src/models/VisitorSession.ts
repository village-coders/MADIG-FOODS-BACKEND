import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IVisitorSession extends Document {
  _id: mongoose.Types.ObjectId;
  visitorId: string;
  ipAddress: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  currentPath: string;
  deviceType: "mobile" | "tablet" | "desktop";
  userAgent: string;
  appInstalled: boolean;
  installedAt?: Date;
  totalPageViews: number;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const visitorSessionSchema = new Schema<IVisitorSession>(
  {
    visitorId: { type: String, required: true, unique: true, index: true },
    ipAddress: { type: String, default: "Unknown", index: true },
    city: { type: String, default: "Unknown" },
    region: { type: String, default: "" },
    country: { type: String, default: "Unknown" },
    countryCode: { type: String, default: "" },
    currentPath: { type: String, default: "/" },
    deviceType: {
      type: String,
      enum: ["mobile", "tablet", "desktop"],
      default: "desktop",
    },
    userAgent: { type: String, default: "" },
    appInstalled: { type: Boolean, default: false, index: true },
    installedAt: { type: Date },
    totalPageViews: { type: Number, default: 1 },
    lastSeenAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

export const VisitorSession: Model<IVisitorSession> =
  mongoose.models.VisitorSession ??
  mongoose.model<IVisitorSession>("VisitorSession", visitorSessionSchema);
