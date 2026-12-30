import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters").max(100),
  role: z.enum(["admin", "staff"]).optional().default("admin"),
});

export const loginSchema = z.object({
  email: z.string().trim().min(2, "Name or email is required"),
  password: z.string().min(1, "Password is required"),
});

export const createProductSchema = z.object({
  name: z.string().trim().min(2, "Product name is required").max(140),
  description: z.string().trim().max(1200).optional().default(""),
  category: z.string().trim().min(1).max(60).optional().default("Pantry & Staples"),
  sku: z.string().trim().max(40).optional(),
  shipmentBatch: z.string().trim().max(60).optional().default("SHP-2026-NEW"),
  price: z.coerce.number().positive("Price must be greater than 0"),
  imageUrl: z.string().trim().optional(),
  type: z.enum(["wholesale", "retail"]),
  quantity: z.coerce.number().int().min(0, "Quantity cannot be negative"),
  unitsPerPack: z.preprocess(
    (val) => (val === "" || val === undefined || val === null ? undefined : Number(val)),
    z.number().int().positive().optional()
  ),
  note: z.string().trim().max(300).optional(),
});

export const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(1200).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  shipmentBatch: z.string().trim().max(60).optional(),
  price: z.coerce.number().positive().optional(),
  imageUrl: z.string().trim().optional(),
  type: z.enum(["wholesale", "retail"]).optional(),
  quantity: z.coerce.number().int().min(0).optional(),
  unitsPerPack: z.preprocess(
    (val) => (val === "" || val === undefined || val === null ? undefined : Number(val)),
    z.number().int().positive().optional()
  ),
  isActive: z.preprocess(
    (val) => (val === "true" ? true : val === "false" ? false : val),
    z.boolean().optional()
  ),
  note: z.string().trim().max(300).optional(),
});

export const adjustQuantitySchema = z.object({
  mode: z.enum(["set", "increment", "decrement"]).default("set"),
  amount: z.coerce.number().int().min(0, "Amount must be 0 or greater"),
  note: z.string().trim().max(300).optional(),
});

export const createSalesLinkSchema = z.object({
  productId: z.string().min(1, "Product ID is required"),
  customPrice: z.preprocess(
    (val) => (val === "" || val === undefined || val === null ? undefined : Number(val)),
    z.number().positive().optional()
  ),
  maxQuantity: z.preprocess(
    (val) => (val === "" || val === undefined || val === null ? undefined : Number(val)),
    z.number().int().positive().optional()
  ),
  note: z.string().trim().max(300).optional(),
  expiresAt: z.string().datetime().optional().or(z.literal("")),
});

export const createPayPalOrderSchema = z.object({
  source: z.enum(["storefront", "sales_link"]),
  salesLinkToken: z.string().trim().optional(),
  quantity: z.coerce.number().int().positive().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.coerce.number().int().positive(),
      })
    )
    .optional(),
  customerEmail: z.string().trim().email("Please enter a valid email address"),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: z.string().trim().max(40).optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
});

export const capturePayPalOrderSchema = z.object({
  paypalOrderId: z.string().trim().min(1, "PayPal order ID is required"),
});

export const updateFulfillmentSchema = z.object({
  fulfillmentStatus: z.enum(["new", "processing", "shipped", "delivered"]),
});

export const customerSendCodeSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
});

export const customerRegisterSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Verification code must be 6 digits"),
  name: z.string().trim().min(2, "Full name is required").max(100),
  password: z.string().min(6, "Password must be at least 6 characters").max(100),
  phone: z.string().trim().max(40).optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
});

export const customerLoginSchema = z.object({
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const customerProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
  billingAddress: z.string().trim().max(300).optional(),
});
