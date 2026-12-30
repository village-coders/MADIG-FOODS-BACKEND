import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IActivityLog extends Document {
  _id: mongoose.Types.ObjectId;
  actorId?: mongoose.Types.ObjectId;
  actorName: string;
  action: string;
  summary: string;
  entityType: "product" | "order" | "sales_link" | "slide" | "staff" | "notification";
  entityId?: string;
  createdAt: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User" },
    actorName: { type: String, required: true, trim: true },
    action: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    entityType: {
      type: String,
      enum: ["product", "order", "sales_link", "slide", "staff", "notification"],
      required: true,
    },
    entityId: { type: String, trim: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

activityLogSchema.index({ createdAt: -1 });

export const ActivityLog: Model<IActivityLog> =
  mongoose.models.ActivityLog ??
  mongoose.model<IActivityLog>("ActivityLog", activityLogSchema);
