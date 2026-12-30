import { Router, type Response, type NextFunction } from "express";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Customer } from "../models/Customer.js";
import { EmailVerification } from "../models/EmailVerification.js";
import { Order } from "../models/Order.js";
import {
  requireCustomerAuth,
  signCustomerToken,
} from "../middleware/auth.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import { sendVerificationCodeEmail } from "../services/email.service.js";
import {
  customerLoginSchema,
  customerProfileUpdateSchema,
  customerRegisterSchema,
  customerSendCodeSchema,
} from "../validators/schemas.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

// Step 1 of Registration: Send a 6-digit verification code to customer's email
router.post("/send-code", async (req, res: Response, next: NextFunction) => {
  try {
    const { email } = customerSendCodeSchema.parse(req.body);

    const existing = await Customer.findOne({ email });
    if (existing) {
      throw new AppError(
        "An account with this email already exists. Please sign in instead.",
        409
      );
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await EmailVerification.deleteMany({ email });
    await EmailVerification.create({
      email,
      codeHash,
      expiresAt,
      attempts: 0,
    });

    const emailResult = await sendVerificationCodeEmail(email, code);

    // Check if this email already has guest or direct sales-link orders
    const linkedOrdersCount = await Order.countDocuments({
      customerEmail: email,
      paymentStatus: "paid",
    });

    res.json({
      success: true,
      message: emailResult.delivered
        ? `Verification code sent to ${email}`
        : `Verification code generated for ${email}`,
      delivered: emailResult.delivered,
      previewCode: emailResult.previewCode,
      linkedOrdersCount,
    });
  } catch (err) {
    next(err);
  }
});

// Step 2 of Registration: Verify 6-digit code, set password, create account & link past orders
router.post("/register", async (req, res: Response, next: NextFunction) => {
  try {
    const data = customerRegisterSchema.parse(req.body);

    const existing = await Customer.findOne({ email: data.email });
    if (existing) {
      throw new AppError("An account with this email already exists. Please sign in.", 409);
    }

    const record = await EmailVerification.findOne({ email: data.email }).sort({
      createdAt: -1,
    });

    if (!record) {
      throw new AppError("Please request a verification code first.", 400);
    }

    if (record.expiresAt.getTime() < Date.now()) {
      await EmailVerification.deleteMany({ email: data.email });
      throw new AppError("Verification code expired. Please request a new code.", 400);
    }

    if (record.attempts >= 5) {
      await EmailVerification.deleteMany({ email: data.email });
      throw new AppError("Too many failed attempts. Please request a new code.", 429);
    }

    const codeValid = await bcrypt.compare(data.code, record.codeHash);
    if (!codeValid) {
      record.attempts += 1;
      await record.save();
      throw new AppError("Incorrect verification code. Please check and try again.", 400);
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    // Pre-fill phone/address from their most recent guest order if they didn't type one
    const latestGuestOrder = await Order.findOne({ customerEmail: data.email }).sort({
      createdAt: -1,
    });

    const customer = await Customer.create({
      name: data.name,
      email: data.email,
      passwordHash,
      phone: data.phone || latestGuestOrder?.customerPhone,
      deliveryAddress: data.deliveryAddress || latestGuestOrder?.deliveryAddress,
      billingAddress: data.deliveryAddress || latestGuestOrder?.deliveryAddress,
      emailVerified: true,
    });

    await EmailVerification.deleteMany({ email: data.email });

    const token = signCustomerToken({
      sub: customer._id.toString(),
      email: customer.email,
      name: customer.name,
    });

    res.status(201).json({
      success: true,
      token,
      customer: {
        id: customer._id.toString(),
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        deliveryAddress: customer.deliveryAddress,
        billingAddress: customer.billingAddress,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Customer Sign In
router.post("/login", async (req, res: Response, next: NextFunction) => {
  try {
    const data = customerLoginSchema.parse(req.body);
    const customer = await Customer.findOne({ email: data.email });
    if (!customer) {
      throw new AppError("Invalid email or password", 401);
    }

    const isMatch = await bcrypt.compare(data.password, customer.passwordHash);
    if (!isMatch) {
      throw new AppError("Invalid email or password", 401);
    }

    const token = signCustomerToken({
      sub: customer._id.toString(),
      email: customer.email,
      name: customer.name,
    });

    res.json({
      success: true,
      token,
      customer: {
        id: customer._id.toString(),
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        deliveryAddress: customer.deliveryAddress,
        billingAddress: customer.billingAddress,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Get current customer profile
router.get(
  "/me",
  requireCustomerAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.json({
      success: true,
      customer: req.customer,
    });
  }
);

// Update customer profile & billing/delivery address
router.patch(
  "/profile",
  requireCustomerAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = customerProfileUpdateSchema.parse(req.body);
      const updated = await Customer.findByIdAndUpdate(
        req.customer?.id,
        {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.deliveryAddress !== undefined
            ? { deliveryAddress: data.deliveryAddress }
            : {}),
          ...(data.billingAddress !== undefined
            ? { billingAddress: data.billingAddress }
            : {}),
        },
        { new: true }
      ).select("name email phone deliveryAddress billingAddress");

      if (!updated) {
        throw new AppError("Customer account not found", 404);
      }

      res.json({
        success: true,
        customer: {
          id: updated._id.toString(),
          name: updated.name,
          email: updated.email,
          phone: updated.phone,
          deliveryAddress: updated.deliveryAddress,
          billingAddress: updated.billingAddress,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Customer Dashboard: Automatically returns ALL orders (storefront + direct sales links) matched by email!
router.get(
  "/dashboard",
  requireCustomerAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const email = req.customer?.email.toLowerCase();
      if (!email) {
        throw new AppError("Unauthorized", 401);
      }

      const orders = await Order.find({ customerEmail: email }).sort({ createdAt: -1 });
      const paidOrders = orders.filter((o) => o.paymentStatus === "paid");

      const totalSpent = Number(
        paidOrders.reduce((sum, o) => sum + o.totalAmount, 0).toFixed(2)
      );

      res.json({
        success: true,
        customer: req.customer,
        orders,
        billingSummary: {
          totalOrders: orders.length,
          paidOrders: paidOrders.length,
          totalSpent,
          salesLinkOrders: paidOrders.filter((o) => o.source === "sales_link").length,
          inTransitOrders: paidOrders.filter(
            (o) =>
              o.fulfillmentStatus === "new" ||
              o.fulfillmentStatus === "processing" ||
              o.fulfillmentStatus === "shipped"
          ).length,
          deliveredOrders: paidOrders.filter((o) => o.fulfillmentStatus === "delivered")
            .length,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
