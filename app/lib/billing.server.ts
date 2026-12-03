// Billing uses Shopify "managed pricing": plans are defined in the Partner
// Dashboard and Shopify hosts the plan-selection page. The app only checks
// whether the shop has an active subscription.
//
// BILLING_REQUIRED=true turns on enforcement: without a plan, relative-mode
// codes are not issued (fixed-mode discounts run inside Shopify and keep
// working; App Store rules don't allow switching off a merchant's live
// discounts as a billing lever without notice).
import type { AdminGraphql } from "./codes.server";

const cache = new Map<string, { active: boolean; name: string | null; at: number }>();
const TTL_MS = 10 * 60 * 1000;

export async function getPlan(admin: AdminGraphql, shop: string, now = Date.now()) {
  const hit = cache.get(shop);
  if (hit && now - hit.at < TTL_MS) return hit;
  const res = await admin(`#graphql
    query Plan { currentAppInstallation { activeSubscriptions { name status } } }`);
  const body: any = await res.json();
  const subs: any[] = body.data?.currentAppInstallation?.activeSubscriptions ?? [];
  const active = subs.find((s) => s.status === "ACTIVE");
  const entry = { active: Boolean(active), name: active?.name ?? null, at: now };
  cache.set(shop, entry);
  return entry;
}

export function clearPlanCache(shop: string) {
  cache.delete(shop);
}

export function billingRequired() {
  return process.env.BILLING_REQUIRED === "true";
}

/** URL of Shopify's hosted plan-selection page for this app. */
export function planSelectionUrl(shop: string) {
  const store = shop.replace(".myshopify.com", "");
  const handle = process.env.APP_HANDLE || "decay";
  return `https://admin.shopify.com/store/${store}/charges/${handle}/pricing_plans`;
}
