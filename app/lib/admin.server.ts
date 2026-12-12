// Admin-side queries used by the app home pages.
import type { AdminGraphql } from "./codes.server";
import { q } from "../db.server";

export type DecayDiscountSummary = {
  id: string;
  title: string;
  status: string;
  mode: "fixed" | "relative" | "unknown";
  tiers: number;
  codesIssued: number;
  timesUsed: number;
};

const LIST = `#graphql
  query DecayDiscounts($after: String) {
    discountNodes(first: 100, after: $after, reverse: true) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        metafield(namespace: "$app", key: "decay-config") { jsonValue }
        discount { __typename ... on DiscountCodeApp { title status asyncUsageCount } }
      }
    }
  }`;

/** Decay discounts are the only code discounts carrying our `$app:decay-config` metafield. */
export async function listDecayDiscounts(admin: AdminGraphql, shop: string): Promise<DecayDiscountSummary[]> {
  return (await listDecayDiscountsWithError(admin, shop)).items;
}

export async function listDecayDiscountsWithError(
  admin: AdminGraphql,
  shop: string,
): Promise<{ items: DecayDiscountSummary[]; error: string | null }> {
  const out: DecayDiscountSummary[] = [];
  let lastListError: string | null = null;
  let after: string | null = null;
  for (let page = 0; page < 5; page++) {
    const res = await admin(LIST, { variables: { after } });
    const body: any = await res.json();
    if (body.errors?.length) {
      lastListError = body.errors.map((e: any) => e.message).join("; ").slice(0, 300);
      console.error(`[decay] listDecayDiscounts for ${shop}: ${lastListError}`);
    }
    const conn = body.data?.discountNodes;
    for (const n of conn?.nodes ?? []) {
      if (n.discount?.__typename !== "DiscountCodeApp" || !n.metafield) continue;
      const cfg = n.metafield.jsonValue ?? {};
      out.push({
        // discountNodes ids are DiscountNode gids; the rest of the app uses DiscountCodeNode ids.
        id: String(n.id).replace("gid://shopify/DiscountNode/", "gid://shopify/DiscountCodeNode/"),
        title: n.discount.title,
        status: n.discount.status,
        mode: cfg.mode === "fixed" || cfg.mode === "relative" ? cfg.mode : "unknown",
        tiers: Array.isArray(cfg.tiers) ? cfg.tiers.length : 0,
        codesIssued: 0,
        timesUsed: Number(n.discount.asyncUsageCount ?? 0),
      });
    }
    if (!conn?.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  if (out.length) {
    const { rows } = await q<{ discount_id: string; n: string }>(
      "SELECT discount_id, count(*)::text AS n FROM decay_issued_code WHERE shop = $1 GROUP BY discount_id",
      [shop],
    );
    const counts = new Map(rows.map((r) => [r.discount_id, Number(r.n)]));
    for (const d of out) d.codesIssued = counts.get(d.id) ?? 0;
  }
  return { items: out, error: lastListError };
}

/**
 * Admin link that opens a new discount of Decay's own type. Shopify needs the
 * function's id; without it, /discounts/new falls back to "Amount off products".
 */
export async function newDecayDiscountUrl(admin: AdminGraphql): Promise<string> {
  try {
    const res = await admin(`#graphql
      query DecayFunction {
        shopifyFunctions(first: 25, apiType: "discount") {
          nodes { id title app { apiKey } }
        }
      }`);
    const body: any = await res.json();
    const nodes: any[] = body.data?.shopifyFunctions?.nodes ?? [];
    const own = nodes.find((n) => n.app?.apiKey === process.env.SHOPIFY_API_KEY) ?? nodes.find((n) => /decay/i.test(n.title));
    if (own?.id) return `shopify://admin/discounts/new/app?functionId=${encodeURIComponent(own.id)}`;
    if (body.errors?.length) console.error(`[decay] shopifyFunctions: ${JSON.stringify(body.errors).slice(0, 300)}`);
  } catch (err) {
    console.error("[decay] could not look up the Decay function", err);
  }
  return "shopify://admin/discounts";
}
