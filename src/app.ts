import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error.middleware.js";
import { getPayPalClientConfig } from "./services/paypal.service.js";
import authRoutes from "./routes/auth.routes.js";
import productRoutes from "./routes/product.routes.js";
import salesLinkRoutes from "./routes/salesLink.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import orderRoutes from "./routes/order.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import slideRoutes from "./routes/slide.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import settingsRoutes from "./routes/settings.routes.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  const allowedOrigins = new Set(
    [
      ...env.FRONTEND_URL.split(",").map((u) => u.trim().replace(/\/$/, "")),
      ...(env.NODE_ENV !== "production"
        ? ["http://localhost:3000", "http://127.0.0.1:3000"]
        : []),
    ].filter(Boolean)
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/$/, "");
        if (allowedOrigins.has(normalized)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS blocked origin: ${origin}`));
      },
      credentials: true,
    })
  );

  const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests. Please slow down." },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many login/verification attempts. Please try again in 15 minutes.",
    },
  });

  app.use("/api", generalLimiter);
  app.use("/api/auth/login", authLimiter);
  app.use("/api/customer/login", authLimiter);
  app.use("/api/customer/send-code", authLimiter);
  app.use("/api/customer/register", authLimiter);

  app.use(morgan("dev"));
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Serve uploaded product images
  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      service: "MADIG FOODS API",
      status: "ok",
      health: "/api/health",
    });
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      service: "MADIG FOODS API",
      status: "ok",
      paypal: getPayPalClientConfig(),
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/sales-links", salesLinkRoutes);
  app.use("/api/payments/paypal", paymentRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/customer", customerRoutes);
  app.use("/api/slides", slideRoutes);
  app.use("/api/analytics", analyticsRoutes);
  app.use("/api/notifications", notificationRoutes);
  app.use("/api/settings", settingsRoutes);

  app.use(errorHandler);

  return app;
}
