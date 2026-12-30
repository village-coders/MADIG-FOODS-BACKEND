import { Router, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import { nanoid } from "nanoid";
import { Product } from "../models/Product.js";
import { SalesLink } from "../models/SalesLink.js";
import { Order, type IOrderItem } from "../models/Order.js";
import { getActiveStoreCurrency } from "../models/StoreSettings.js";
import { AppError } from "../middleware/error.middleware.js";
import {
  capturePayPalOrder,
  createPayPalOrder,
  getPayPalClientConfig,
} from "../services/paypal.service.js";
import {
  capturePayPalOrderSchema,
  createPayPalOrderSchema,
} from "../validators/schemas.js";
import { env } from "../config/env.js";
import { sendPushToAdmins, sendPushToCustomer } from "../services/push.service.js";

const router = Router();

// Public: PayPal SDK config for frontend (uses live store currency, defaulting to GBP)
router.get("/config", async (_req, res: Response, next: NextFunction) => {
  try {
    const storeCurrency = await getActiveStoreCurrency();
    const paypalCurrency = storeCurrency === "NGN" ? "GBP" : storeCurrency;
    res.json({
      success: true,
      ...getPayPalClientConfig(),
      currency: paypalCurrency,
      storeCurrency,
    });
  } catch (err) {
    next(err);
  }
});

// Public (No login): Create PayPal Order for either Direct Sales Link or Storefront Cart
router.post("/create-order", async (req, res: Response, next: NextFunction) => {
  try {
    const data = createPayPalOrderSchema.parse(req.body);
    const orderItems: IOrderItem[] = [];

    if (data.source === "sales_link") {
      if (!data.salesLinkToken) {
        throw new AppError("Sales link token is required", 400);
      }

      const qty = data.quantity ?? 1;
      const link = await SalesLink.findOne({ token: data.salesLinkToken });
      if (!link || !link.isActive) {
        throw new AppError("Sales link is invalid or inactive", 404);
      }
      if (link.expiresAt && link.expiresAt.getTime() < Date.now()) {
        throw new AppError("Sales link has expired", 410);
      }

      const product = await Product.findById(link.productId);
      if (!product || !product.isActive) {
        throw new AppError("Product is no longer available", 404);
      }

      const maxAllowed = link.maxQuantity
        ? Math.min(link.maxQuantity, product.quantity)
        : product.quantity;

      if (qty > maxAllowed) {
        const unit = product.type === "wholesale" ? "pack(s)" : "unit(s)";
        throw new AppError(`Only ${maxAllowed} ${unit} available for this order`, 400);
      }

      const unitPrice = link.customPrice ?? product.price;
      orderItems.push({
        productId: product._id,
        productName: product.name,
        productImage: product.imageUrl,
        type: product.type,
        unitPrice,
        quantity: qty,
        lineTotal: Number((unitPrice * qty).toFixed(2)),
      });
    } else {
      if (!data.items || data.items.length === 0) {
        throw new AppError("Cart is empty", 400);
      }

      for (const item of data.items) {
        if (!mongoose.isValidObjectId(item.productId)) {
          throw new AppError("Invalid product in cart", 400);
        }
        const product = await Product.findById(item.productId);
        if (!product || !product.isActive) {
          throw new AppError("One of the products in your cart is unavailable", 404);
        }
        if (item.quantity > product.quantity) {
          const unit = product.type === "wholesale" ? "pack(s)" : "unit(s)";
          throw new AppError(
            `Only ${product.quantity} ${unit} left for ${product.name}`,
            400
          );
        }
        orderItems.push({
          productId: product._id,
          productName: product.name,
          productImage: product.imageUrl,
          type: product.type,
          unitPrice: product.price,
          quantity: item.quantity,
          lineTotal: Number((product.price * item.quantity).toFixed(2)),
        });
      }
    }

    const subtotal = Number(
      orderItems.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2)
    );
    const totalAmount = subtotal;
    const orderNumber = `MF-${nanoid(8).toUpperCase()}`;

    const summaryDescription =
      orderItems.length === 1
        ? `MADIG FOODS - ${orderItems[0]?.productName}`
        : `MADIG FOODS Order (${orderItems.length} items)`;

    const storeCurrency = await getActiveStoreCurrency();
    const paypalCurrency = storeCurrency === "NGN" ? "GBP" : storeCurrency;

    const paypalResult = await createPayPalOrder({
      amount: totalAmount,
      currency: paypalCurrency,
      referenceId: orderNumber,
      description: summaryDescription,
      customerEmail: data.customerEmail,
    });

    const order = await Order.create({
      orderNumber,
      customerEmail: data.customerEmail,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      deliveryAddress: data.deliveryAddress,
      source: data.source,
      salesLinkToken: data.salesLinkToken,
      items: orderItems,
      subtotal,
      totalAmount,
      currency: storeCurrency,
      paymentProvider: "paypal",
      paypalOrderId: paypalResult.paypalOrderId,
      paymentStatus: "pending",
      fulfillmentStatus: "new",
    });

    res.status(201).json({
      success: true,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      paypalOrderId: paypalResult.paypalOrderId,
      amount: totalAmount,
      currency: storeCurrency,
      mode: paypalResult.mode,
    });
  } catch (err) {
    next(err);
  }
});

// Public (No login): Capture PayPal Payment, deduct stock, and record audit trail
router.post("/capture-order", async (req, res: Response, next: NextFunction) => {
  try {
    const { paypalOrderId } = capturePayPalOrderSchema.parse(req.body);
    const order = await Order.findOne({ paypalOrderId });

    if (!order) {
      throw new AppError("Order not found for this PayPal transaction", 404);
    }

    if (order.paymentStatus === "paid") {
      res.json({
        success: true,
        order,
        message: "Order already captured",
      });
      return;
    }

    // Verify stock is still available before capturing
    for (const item of order.items) {
      const product = await Product.findById(item.productId);
      if (!product || product.quantity < item.quantity) {
        order.paymentStatus = "failed";
        await order.save();
        throw new AppError(
          `Insufficient stock remaining for ${item.productName}`,
          409
        );
      }
    }

    const capture = await capturePayPalOrder(paypalOrderId);

    // Deduct stock and record who/what updated the quantity
    const actorLabel =
      order.source === "sales_link"
        ? `Sales Link Order (${order.customerEmail})`
        : `Storefront Order (${order.customerEmail})`;

    for (const item of order.items) {
      const product = await Product.findById(item.productId);
      if (!product) continue;

      const prevQty = product.quantity;
      const newQty = Math.max(0, prevQty - item.quantity);
      product.quantity = newQty;
      product.lastUpdatedByName = actorLabel;
      product.lastUpdatedAt = new Date();
      product.quantityHistory.unshift({
        previousQuantity: prevQty,
        newQuantity: newQty,
        delta: -item.quantity,
        updatedByName: actorLabel,
        source: order.source === "sales_link" ? "sales_link_sale" : "storefront_sale",
        note: `Paid via PayPal (${order.orderNumber})`,
        createdAt: new Date(),
      });
      await product.save();
    }

    // Update sales link metrics if applicable
    if (order.source === "sales_link" && order.salesLinkToken) {
      const totalUnits = order.items.reduce((acc, i) => acc + i.quantity, 0);
      await SalesLink.updateOne(
        { token: order.salesLinkToken },
        { $inc: { ordersCount: 1, totalUnitsSold: totalUnits } }
      );
    }

    order.paymentStatus = "paid";
    order.paypalCaptureId = capture.captureId;
    await order.save();

    const currencySym =
      order.currency === "GBP"
        ? "£"
        : order.currency === "EUR"
          ? "€"
          : order.currency === "NGN"
            ? "₦"
            : "$";

    // Send real-time PWA push notifications to Admins & Customer
    void sendPushToAdmins({
      title: `New Order ${order.orderNumber} (${currencySym}${order.totalAmount.toFixed(2)})`,
      body: `${order.customerEmail} paid via ${
        order.source === "sales_link" ? "Direct Sales Link" : "Storefront"
      }.`,
      url: "/admin",
      tag: `new-order-${order.orderNumber}`,
    });

    void sendPushToCustomer(order.customerEmail, {
      title: `Order ${order.orderNumber} Confirmed!`,
      body: `Thank you for your MADIG FOODS order (${currencySym}${order.totalAmount.toFixed(2)}). Tap to track status.`,
      url: "/account",
      tag: `order-${order.orderNumber}`,
    });

    res.json({
      success: true,
      order,
      capture,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
