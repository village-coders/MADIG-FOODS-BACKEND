import { nanoid } from "nanoid";
import { env, isPayPalConfigured } from "../config/env.js";
import { AppError } from "../middleware/error.middleware.js";

const PAYPAL_BASE_URL =
  env.PAYPAL_MODE === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

export interface PayPalCreateOrderResult {
  paypalOrderId: string;
  mode: "live" | "sandbox" | "demo";
  status: string;
}

export interface PayPalCaptureResult {
  paypalOrderId: string;
  captureId: string;
  status: string;
  payerEmail?: string;
  mode: "live" | "sandbox" | "demo";
}

async function getPayPalAccessToken(): Promise<string> {
  if (!isPayPalConfigured) {
    throw new AppError("PayPal credentials are not configured", 500);
  }

  const auth = Buffer.from(
    `${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`
  ).toString("base64");

  const response = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new AppError(`PayPal authentication failed: ${errText}`, 502);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new AppError("PayPal did not return an access token", 502);
  }
  return data.access_token;
}

export async function createPayPalOrder(params: {
  amount: number;
  currency: string;
  referenceId: string;
  description: string;
  customerEmail: string;
}): Promise<PayPalCreateOrderResult> {
  if (!isPayPalConfigured) {
    return {
      paypalOrderId: `DEMO-PP-${nanoid(12).toUpperCase()}`,
      mode: "demo",
      status: "CREATED",
    };
  }

  const accessToken = await getPayPalAccessToken();

  const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: params.referenceId,
          description: params.description.slice(0, 127),
          amount: {
            currency_code: params.currency,
            value: params.amount.toFixed(2),
          },
        },
      ],
      payment_source: {
        paypal: {
          email_address: params.customerEmail,
          experience_context: {
            brand_name: "MADIG FOODS",
            shipping_preference: "NO_SHIPPING",
            user_action: "PAY_NOW",
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new AppError(`PayPal order creation failed: ${errText}`, 502);
  }

  const data = (await response.json()) as { id?: string; status?: string };
  if (!data.id) {
    throw new AppError("PayPal did not return an order ID", 502);
  }

  return {
    paypalOrderId: data.id,
    mode: env.PAYPAL_MODE,
    status: data.status ?? "CREATED",
  };
}

export async function capturePayPalOrder(
  paypalOrderId: string
): Promise<PayPalCaptureResult> {
  if (!isPayPalConfigured || paypalOrderId.startsWith("DEMO-PP-")) {
    return {
      paypalOrderId,
      captureId: `DEMO-CAP-${nanoid(10).toUpperCase()}`,
      status: "COMPLETED",
      mode: "demo",
    };
  }

  const accessToken = await getPayPalAccessToken();

  const response = await fetch(
    `${PAYPAL_BASE_URL}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new AppError(`PayPal payment capture failed: ${errText}`, 502);
  }

  const data = (await response.json()) as {
    id: string;
    status: string;
    payer?: { email_address?: string };
    purchase_units?: Array<{
      payments?: {
        captures?: Array<{ id?: string; status?: string }>;
      };
    }>;
  };

  const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
  if (data.status !== "COMPLETED" && capture?.status !== "COMPLETED") {
    throw new AppError(`PayPal payment not completed (status: ${data.status})`, 400);
  }

  return {
    paypalOrderId: data.id,
    captureId: capture?.id ?? data.id,
    status: "COMPLETED",
    payerEmail: data.payer?.email_address,
    mode: env.PAYPAL_MODE,
  };
}

export function getPayPalClientConfig() {
  return {
    configured: isPayPalConfigured,
    clientId: env.PAYPAL_CLIENT_ID || null,
    currency: env.PAYPAL_CURRENCY,
    mode: isPayPalConfigured ? env.PAYPAL_MODE : ("demo" as const),
  };
}
