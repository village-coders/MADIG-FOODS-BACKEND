import * as webpush from "web-push";
import { env } from "../config/env.js";
import { PushSubscription } from "../models/PushSubscription.js";

let resolvedPublicKey = env.VAPID_PUBLIC_KEY.trim();
let resolvedPrivateKey = env.VAPID_PRIVATE_KEY.trim();
let vapidInitialized = false;

function ensureVapidReady(): { publicKey: string; privateKey: string } {
  if (!vapidInitialized) {
    if (!resolvedPublicKey || !resolvedPrivateKey) {
      const generated = webpush.generateVAPIDKeys();
      resolvedPublicKey = generated.publicKey;
      resolvedPrivateKey = generated.privateKey;
      console.log(
        "[Push] Generated ephemeral VAPID keys (set VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY in Render env for persistent notifications)"
      );
    }

    webpush.setVapidDetails(
      env.VAPID_SUBJECT || "mailto:admin@madigfoods.com",
      resolvedPublicKey,
      resolvedPrivateKey
    );
    vapidInitialized = true;
  }

  return { publicKey: resolvedPublicKey, privateKey: resolvedPrivateKey };
}

export function getVapidPublicKey(): string {
  return ensureVapidReady().publicKey;
}

export interface PushMessagePayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

async function deliverToSubscriptions(
  subs: Array<{ _id: unknown; endpoint: string; keys: { p256dh: string; auth: string } }>,
  payload: PushMessagePayload
): Promise<{ sent: number; failed: number; lastError?: string }> {
  ensureVapidReady();

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/",
    tag: payload.tag || "madig-foods",
    icon: "/images/madig-logo.jpg",
    badge: "/images/madig-logo.jpg",
  });

  let sent = 0;
  let failed = 0;
  let lastError: string | undefined;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
          },
          body
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? (err as { statusCode?: number }).statusCode
            : undefined;
        const errBody =
          typeof err === "object" && err !== null && "body" in err
            ? String((err as { body?: unknown }).body || "")
            : err instanceof Error
              ? err.message
              : "Push delivery failed";
        lastError = statusCode ? `HTTP ${statusCode}: ${errBody}` : errBody;

        // Remove expired, revoked, or VAPID-key-mismatched subscriptions cleanly
        if (
          statusCode === 400 ||
          statusCode === 401 ||
          statusCode === 403 ||
          statusCode === 404 ||
          statusCode === 410
        ) {
          await PushSubscription.deleteOne({ _id: sub._id }).catch(() => undefined);
        }
      }
    })
  );

  return { sent, failed, lastError };
}

export async function sendPushToAdmins(payload: PushMessagePayload) {
  const subs = await PushSubscription.find({ audience: "admin" });
  if (subs.length === 0) return { sent: 0, failed: 0 };
  return deliverToSubscriptions(subs, payload);
}

export async function sendPushToCustomer(
  customerEmail: string,
  payload: PushMessagePayload
) {
  const subs = await PushSubscription.find({
    audience: "customer",
    customerEmail: customerEmail.toLowerCase().trim(),
  });
  if (subs.length === 0) return { sent: 0, failed: 0 };
  return deliverToSubscriptions(subs, payload);
}

export async function sendPushToAllCustomers(payload: PushMessagePayload) {
  const subs = await PushSubscription.find({ audience: "customer" });
  if (subs.length === 0) return { sent: 0, failed: 0 };
  return deliverToSubscriptions(subs, payload);
}
