import mongoose, { Schema, type Document, type Model } from "mongoose";

export type SupportedCurrency = "GBP" | "USD" | "EUR" | "CAD" | "NGN";

export interface IStoreSettings extends Document {
  key: string;
  currency: SupportedCurrency;
  updatedByName?: string;
  updatedById?: mongoose.Types.ObjectId;
  updatedAt: Date;
  createdAt: Date;
}

const storeSettingsSchema = new Schema<IStoreSettings>(
  {
    key: { type: String, required: true, unique: true, default: "global" },
    currency: {
      type: String,
      enum: ["GBP", "USD", "EUR", "CAD", "NGN"],
      default: "GBP",
    },
    updatedByName: { type: String, trim: true },
    updatedById: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

export const StoreSettings: Model<IStoreSettings> =
  mongoose.models.StoreSettings ??
  mongoose.model<IStoreSettings>("StoreSettings", storeSettingsSchema);

export async function getActiveStoreCurrency(): Promise<SupportedCurrency> {
  const settings = await StoreSettings.findOne({ key: "global" }).lean();
  return (settings?.currency as SupportedCurrency) || "GBP";
}
