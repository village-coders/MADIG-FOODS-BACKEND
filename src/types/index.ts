import type { Request } from "express";

export type UserRole = "admin" | "staff";
export type ProductType = "wholesale" | "retail";
export type QuantityUpdateSource =
  | "initial_shipment"
  | "admin_edit"
  | "storefront_sale"
  | "sales_link_sale";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthenticatedCustomer {
  id: string;
  name: string;
  email: string;
  phone?: string;
  deliveryAddress?: string;
  billingAddress?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  customer?: AuthenticatedCustomer;
}

export function formatProductQuantity(quantity: number, type: ProductType): string {
  if (type === "wholesale") {
    return `${quantity} ${quantity === 1 ? "pack" : "packs"}`;
  }
  return `${quantity}`;
}
