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
};

const LIST = `#graphql
  query DecayDiscounts($after: String) {
    codeDiscountNodes(first: 100, after: $after, reverse: true) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        metafield(namespace: "$app", key: "decay-config") { jsonValue }
        codeDiscount { __typename ... on DiscountCodeApp { title status } }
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
): Promise<{ items: DecayDiscountSummary[]; error: string | null; scanned: string }> {
  const out: DecayDiscountSummary[] = [];
  const seen: string[] = [];
  let lastListError: string | null = null;
  let after: string | null = null;
  for (let page = 0; page < 5; page++) {
    const res = await admin(LIST, { variables: { after } });
    const body: any = await res.json();
    if (body.errors?.length) {
      lastListError = body.errors.map((e: any) => e.message).join("; ").slice(0, 300);
      console.error(`[decay] listDecayDiscounts for ${shop}: ${lastListError}`);
    }
    const conn = body.data?.codeDiscountNodes;
    for (const n of conn?.nodes ?? []) {
      seen.push(`${n.codeDiscount?.__typename}:${n.metafield ? "mf" : "none"}`);
      if (n.codeDiscount?.__typename !== "DiscountCodeApp" || !n.metafield) continue;
      const cfg = n.metafield.jsonValue ?? {};
      out.push({
        id: n.id,
        title: n.codeDiscount.title,
        status: n.codeDiscount.status,
        mode: cfg.mode === "fixed" || cfg.mode === "relative" ? cfg.mode : "unknown",
        tiers: Array.isArray(cfg.tiers) ? cfg.tiers.length : 0,
        codesIssued: 0,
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
  return { items: out, error: lastListError, scanned: `${seen.length} code discounts (${seen.join(", ")})` };
}
