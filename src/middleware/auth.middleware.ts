import type { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { Customer } from "../models/Customer.js";
import type { AuthenticatedRequest, UserRole } from "../types/index.js";

interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
}

export function signAuthToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}

interface CustomerJwtPayload {
  sub: string;
  email: string;
  name: string;
  kind: "customer";
}

export function signCustomerToken(payload: Omit<CustomerJwtPayload, "kind">): string {
  return jwt.sign({ ...payload, kind: "customer" }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}

export async function requireCustomerAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ success: false, message: "Please sign in to continue" });
      return;
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.JWT_SECRET) as CustomerJwtPayload;

    if (decoded.kind !== "customer") {
      res.status(401).json({ success: false, message: "Invalid customer session" });
      return;
    }

    const customer = await Customer.findById(decoded.sub).select(
      "name email phone deliveryAddress billingAddress"
    );
    if (!customer) {
      res.status(401).json({ success: false, message: "Customer account not found" });
      return;
    }

    req.customer = {
      id: customer._id.toString(),
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      deliveryAddress: customer.deliveryAddress,
      billingAddress: customer.billingAddress,
    };

    next();
  } catch {
    res.status(401).json({ success: false, message: "Session expired. Please sign in again." });
  }
}

export async function requireAdminAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;

    const user = await User.findById(decoded.sub).select("name email role");
    if (!user) {
      res.status(401).json({ success: false, message: "User account not found" });
      return;
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    next();
  } catch {
    res.status(401).json({ success: false, message: "Invalid or expired session token" });
  }
}
