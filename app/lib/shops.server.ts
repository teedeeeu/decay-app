import { q } from "../db.server";
import { encrypt } from "./crypto.server";

export type ShopSettings = {
  shop: string;
  klaviyoConnected: boolean;
  klaviyoTestedAt: Date | null;
  revealOnScreen: boolean;
  dailyCodeCap: number;
  embedSeenAt: Date | null;
  reviewPromptAt: Date | null;
  reviewPromptResult: string | null;
};

export async function ensureShop(shop: string) {
  await q(
    `INSERT INTO decay_shop (shop) VALUES ($1)
     ON CONFLICT (shop) DO UPDATE SET uninstalled_at = NULL`,
    [shop],
  );
}

export async function getShopSettings(shop: string): Promise<ShopSettings> {
  await ensureShop(shop);
  const { rows } = await q("SELECT * FROM decay_shop WHERE shop = $1", [shop]);
  const r = rows[0];
  return {
    shop,
    klaviyoConnected: Boolean(r.klaviyo_key_enc),
    klaviyoTestedAt: r.klaviyo_tested_at,
    revealOnScreen: r.reveal_on_screen,
    dailyCodeCap: r.daily_code_cap,
    embedSeenAt: r.embed_seen_at ?? null,
    reviewPromptAt: r.review_prompt_at ?? null,
    reviewPromptResult: r.review_prompt_result ?? null,
  };
}

// App Store review request (App Bridge Reviews API). Shopify enforces its own
// limits (once per 60 days, three times a year); we also stop asking for good
// once the merchant has reviewed or can't review.
const FINAL_REVIEW_RESULTS = new Set(["success", "already-reviewed", "merchant-ineligible"]);
const WAIT_REVIEW_RESULTS = new Set(["cooldown-period", "annual-limit-reached"]);

export function shouldAskForReview(s: ShopSettings, codesUsed: number, now = Date.now()) {
  if (codesUsed < 1) return false;
  if (s.reviewPromptResult && FINAL_REVIEW_RESULTS.has(s.reviewPromptResult)) return false;
  if (s.reviewPromptAt && now - new Date(s.reviewPromptAt).getTime() < 60 * 86400_000) return false;
  return true;
}

/** Store what Shopify answered. Only answers that mean "not now" or "never" are remembered. */
export async function recordReviewPrompt(shop: string, result: string) {
  const code = String(result).slice(0, 40);
  if (FINAL_REVIEW_RESULTS.has(code) || WAIT_REVIEW_RESULTS.has(code)) {
    await q("UPDATE decay_shop SET review_prompt_at = now(), review_prompt_result = $2 WHERE shop = $1", [shop, code]);
  }
}

/** The storefront embed called the app: remember it (at most once an hour). */
export async function markEmbedSeen(shop: string) {
  await q(
    "UPDATE decay_shop SET embed_seen_at = now() WHERE shop = $1 AND (embed_seen_at IS NULL OR embed_seen_at < now() - interval '1 hour')",
    [shop],
  );
}

export async function saveKlaviyoKey(shop: string, apiKey: string | null) {
  await ensureShop(shop);
  await q("UPDATE decay_shop SET klaviyo_key_enc = $2, klaviyo_tested_at = NULL WHERE shop = $1", [
    shop,
    apiKey ? encrypt(apiKey) : null,
  ]);
}

export async function markKlaviyoTested(shop: string) {
  await q("UPDATE decay_shop SET klaviyo_tested_at = now() WHERE shop = $1", [shop]);
}

export async function saveShopOptions(shop: string, opts: { revealOnScreen: boolean; dailyCodeCap: number }) {
  await ensureShop(shop);
  await q("UPDATE decay_shop SET reveal_on_screen = $2, daily_code_cap = $3 WHERE shop = $1", [
    shop,
    opts.revealOnScreen,
    Math.max(1, Math.min(100000, Math.round(opts.dailyCodeCap))),
  ]);
}

export async function codesIssuedSince(shop: string, since: Date): Promise<number> {
  const { rows } = await q<{ n: string }>(
    "SELECT count(*)::text AS n FROM decay_issued_code WHERE shop = $1 AND created_at >= $2",
    [shop, since],
  );
  return Number(rows[0].n);
}

// ---------- form → discount mappings ----------

export type Mapping = { id: string; provider: string; formId: string; discountId: string };

export async function listMappings(shop: string): Promise<Mapping[]> {
  const { rows } = await q(
    "SELECT id::text, provider, form_id, discount_id FROM decay_form_mapping WHERE shop = $1 ORDER BY created_at",
    [shop],
  );
  return rows.map((r) => ({ id: r.id, provider: r.provider, formId: r.form_id, discountId: r.discount_id }));
}

export async function addMapping(shop: string, provider: string, formId: string, discountId: string) {
  await ensureShop(shop);
  await q(
    `INSERT INTO decay_form_mapping (shop, provider, form_id, discount_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (shop, provider, form_id) DO UPDATE SET discount_id = EXCLUDED.discount_id`,
    [shop, provider, formId, discountId],
  );
}

export async function removeMapping(shop: string, id: string) {
  await q("DELETE FROM decay_form_mapping WHERE shop = $1 AND id = $2", [shop, id]);
}

export async function findMapping(shop: string, provider: string, formId: string): Promise<string | null> {
  const { rows } = await q("SELECT discount_id FROM decay_form_mapping WHERE shop = $1 AND provider = $2 AND form_id = $3", [
    shop,
    provider,
    formId,
  ]);
  return rows[0]?.discount_id ?? null;
}

// ---------- privacy ----------

export async function deleteShopData(shop: string) {
  await q("DELETE FROM decay_shop WHERE shop = $1", [shop]); // cascades to mappings and codes
  await q("DELETE FROM decay_rate WHERE key LIKE $1", [`%:${shop}:%`]);
}

export async function deleteCustomerCodes(shop: string, emailHash: string) {
  const { rowCount } = await q("DELETE FROM decay_issued_code WHERE shop = $1 AND email_hash = $2", [shop, emailHash]);
  return rowCount ?? 0;
}

export async function countCustomerCodes(shop: string, emailHash: string) {
  const { rows } = await q<{ n: string }>(
    "SELECT count(*)::text AS n FROM decay_issued_code WHERE shop = $1 AND email_hash = $2",
    [shop, emailHash],
  );
  return Number(rows[0].n);
}
