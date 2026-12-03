// Billing uses Shopify App Pricing: plans (Free, Monthly, Yearly) are defined
// in the Partner Dashboard and Shopify hosts the plan-selection page. The app
// only reads the shop's active subscription.
//
// What a plan unlocks:
//   - Fixed schedules run entirely inside Shopify: free and unlimited, always.
//   - Per-customer codes: FREE_CODES_PER_MONTH new codes per calendar month
//     (UTC) without a paid plan; unlimited with any paid plan.
// Codes already issued keep working whatever the plan, and a customer who
// asks again gets their existing code even when the free limit is reached.
import type { AdminGraphql } from "./codes.server";

export type Plan = { paid: boolean; name: string | null; at: number };

const cache = new Map<string, Plan>();
const TTL_MS = 10 * 60 * 1000;

export function freeCodesPerMonth(): number {
  const n = Number(process.env.FREE_CODES_PER_MONTH ?? 50);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 50;
}

/** A plan is paid when an active subscription exists that isn't the free plan. */
export async function getPlan(admin: AdminGraphql, shop: string, now = Date.now()): Promise<Plan> {
  const hit = cache.get(shop);
  if (hit && now - hit.at < TTL_MS) return hit;
  const res = await admin(`#graphql
    query Plan { currentAppInstallation { activeSubscriptions { name status } } }`);
  const body: any = await res.json();
  const subs: any[] = body.data?.currentAppInstallation?.activeSubscriptions ?? [];
  const paid = subs.find((s) => s.status === "ACTIVE" && !/free/i.test(s.name || ""));
  const entry: Plan = { paid: Boolean(paid), name: paid?.name ?? null, at: now };
  cache.set(shop, entry);
  return entry;
}

export function clearPlanCache(shop?: string) {
  if (shop) cache.delete(shop);
  else cache.clear();
}

export function startOfMonthUTC(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** URL of Shopify's hosted plan-selection page for this app. */
export function planSelectionUrl(shop: string) {
  const store = shop.replace(".myshopify.com", "");
  const handle = process.env.APP_HANDLE || "decay";
  return `https://admin.shopify.com/store/${store}/charges/${handle}/pricing_plans`;
}
