import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ICustomer extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  phone?: string;
  deliveryAddress?: string;
  billingAddress?: string;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 40,
    },
    deliveryAddress: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    billingAddress: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    emailVerified: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Customer: Model<ICustomer> =
  mongoose.models.Customer ?? mongoose.model<ICustomer>("Customer", customerSchema);
