import { webcrypto, createHash } from "node:crypto";
import { makeCode, validateConfig, sortedTiers } from "../../extensions/decay-discount/src/decay.js";
import { storeLocalHourIndex } from "./time.server";
import { sendKlaviyoEvent } from "./klaviyo.server";
import { decrypt } from "./crypto.server";
import { q } from "../db.server";
import { ensureShop } from "./shops.server";

/** Minimal shape of the Admin API client the Shopify library gives us. */
export type AdminGraphql = (query: string, opts?: { variables?: Record<string, unknown> }) => Promise<Response>;

async function gql<T = any>(admin: AdminGraphql, query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await admin(query, { variables });
  const body: any = await res.json();
  if (body.errors?.length) throw new Error(`Admin API: ${JSON.stringify(body.errors).slice(0, 500)}`);
  return body.data as T;
}

/** What the code is worth right after it's issued, e.g. "50% off" or "10 EUR off". */
export function firstStepLabel(config: any, currency: string): string | null {
  const first = sortedTiers(config)[0] as any;
  const v = Number(first?.value ?? first?.percentage);
  if (!(v > 0)) return null;
  return config.valueType === "amount" ? `${v} ${currency} off` : `${v}% off`;
}

export function hashEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

export class IssueError extends Error {
  constructor(
    public code: "notDecay" | "notRelative" | "inactive" | "invalidConfig" | "createFailed" | "freeLimit",
    message: string,
  ) {
    super(message);
  }
}

export type DecayDiscount = {
  id: string;
  title: string;
  status: string;
  endsAt: string | null;
  config: any;
};

const DISCOUNT_QUERY = `#graphql
  query DecayDiscount($id: ID!) {
    shop { ianaTimezone currencyCode }
    discountNode(id: $id) {
      id
      metafield(namespace: "$app", key: "decay-config") { jsonValue }
      discount {
        __typename
        ... on DiscountCodeApp { title status endsAt }
      }
    }
  }`;

/** Loads a discount and refuses anything that isn't an active relative-mode Decay discount. */
export async function loadDecayDiscount(admin: AdminGraphql, discountId: string) {
  // codeDiscountNode/codeDiscountNodes don't return discounts made with an app's
  // function, so look the discount up as a DiscountNode (same numeric id).
  const nodeId = discountId.replace("gid://shopify/DiscountCodeNode/", "gid://shopify/DiscountNode/");
  const data = await gql(admin, DISCOUNT_QUERY, { id: nodeId });
  const node = data.discountNode;
  if (!node || node.discount?.__typename !== "DiscountCodeApp" || !node.metafield?.jsonValue) {
    throw new IssueError("notDecay", "Not a Decay discount");
  }
  const config = node.metafield.jsonValue;
  if (validateConfig(config).length) throw new IssueError("invalidConfig", "Discount settings are incomplete");
  if (config.mode !== "relative") throw new IssueError("notRelative", "Discount is not in relative mode");
  if (node.discount.status !== "ACTIVE") throw new IssueError("inactive", "Discount is not active");
  const discount: DecayDiscount = {
    id: discountId,
    title: node.discount.title,
    status: node.discount.status,
    endsAt: node.discount.endsAt,
    config,
  };
  return { discount, timezone: data.shop.ianaTimezone as string, currency: data.shop.currencyCode as string };
}

const BULK_ADD = `#graphql
  mutation AddCode($discountId: ID!, $codes: [DiscountRedeemCodeInput!]!) {
    discountRedeemCodeBulkAdd(discountId: $discountId, codes: $codes) {
      bulkCreation { id }
      userErrors { field message }
    }
  }`;

const BULK_STATUS = `#graphql
  query BulkStatus($id: ID!) {
    discountRedeemCodeBulkCreation(id: $id) { done importedCount failedCount }
  }`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Adds one new unique code to the discount. discountRedeemCodeBulkAdd is
 * asynchronous, so we poll; a failure is almost always a duplicate code, so we
 * retry with a new random part.
 */
export async function createCode(
  admin: AdminGraphql,
  discountId: string,
  prefix: string,
  hourIndex: number,
  { attempts = 3, pollMs = 300, maxPolls = 20 } = {},
): Promise<string> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const bytes = webcrypto.getRandomValues(new Uint8Array(5));
    const code = makeCode(prefix, hourIndex, bytes);
    const data = await gql(admin, BULK_ADD, { discountId, codes: [{ code }] });
    const result = data.discountRedeemCodeBulkAdd;
    if (result.userErrors?.length) {
      throw new IssueError("createFailed", result.userErrors.map((e: any) => e.message).join("; "));
    }
    const bulkId = result.bulkCreation?.id;
    for (let i = 0; i < maxPolls; i++) {
      const s = (await gql(admin, BULK_STATUS, { id: bulkId })).discountRedeemCodeBulkCreation;
      if (s?.done) {
        if (s.importedCount === 1) return code;
        break; // failed (duplicate) → retry with a new code
      }
      await sleep(pollMs);
    }
  }
  throw new IssueError("createFailed", "Could not create a unique code");
}

export type IssueResult = { code: string; created: boolean; discount: DecayDiscount; currency: string };

/**
 * Returns the customer's code for this discount, creating it on first request.
 * One code per (shop, discount, email).
 */
export async function issueCode(params: {
  admin: AdminGraphql;
  shop: string;
  discountId: string;
  email: string;
  now?: Date;
  fetchImpl?: typeof fetch;
  /** Runs only when a NEW code is about to be created; throw an IssueError to refuse. */
  beforeCreate?: () => Promise<void>;
}): Promise<IssueResult> {
  const { admin, shop, discountId, now = new Date(), fetchImpl, beforeCreate } = params;
  const email = params.email.trim().toLowerCase();
  const emailHash = hashEmail(email);
  const { discount, timezone, currency } = await loadDecayDiscount(admin, discountId);

  const existing = await q<{ code: string }>(
    "SELECT code FROM decay_issued_code WHERE shop = $1 AND discount_id = $2 AND email_hash = $3",
    [shop, discountId, emailHash],
  );
  if (existing.rows[0]) return { code: existing.rows[0].code, created: false, discount, currency };

  if (beforeCreate) await beforeCreate();
  await ensureShop(shop);
  const code = await createCode(admin, discountId, discount.config.codePrefix || "", storeLocalHourIndex(timezone, now));

  const inserted = await q<{ code: string }>(
    `INSERT INTO decay_issued_code (shop, discount_id, email_hash, code, created_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (shop, discount_id, email_hash) DO UPDATE SET email_hash = EXCLUDED.email_hash
     RETURNING code`,
    [shop, discountId, emailHash, code, now],
  );
  const finalCode = inserted.rows[0].code; // a concurrent request may have won; use its code
  const created = finalCode === code;

  if (created) await notifyKlaviyo({ shop, email, code, discount, currency, fetchImpl });
  return { code: finalCode, created, discount, currency };
}

async function notifyKlaviyo(p: {
  shop: string;
  email: string;
  code: string;
  discount: DecayDiscount;
  currency: string;
  fetchImpl?: typeof fetch;
}) {
  const row = await q<{ klaviyo_key_enc: string | null }>("SELECT klaviyo_key_enc FROM decay_shop WHERE shop = $1", [p.shop]);
  const enc = row.rows[0]?.klaviyo_key_enc;
  if (!enc) return;
  const cfg = p.discount.config;
  const result = await sendKlaviyoEvent(
    decrypt(enc),
    p.email,
    {
      code: p.code,
      discount_title: p.discount.title,
      value_type: cfg.valueType,
      currency: p.currency,
      valid_hours: cfg.endsAfterHours || null,
      tiers: sortedTiers(cfg).map((t: any) => ({ value: t.value ?? t.percentage, after_hours: t.afterHours })),
      first_value: sortedTiers(cfg)[0]?.value ?? null,
    },
    `decay-${p.code}`,
    p.fetchImpl,
  );
  // The code is already created and returned to the customer; a Klaviyo
  // failure must not break the signup. Log it for the merchant's status page.
  if (!result.ok) console.error(`[decay] Klaviyo event failed for ${p.shop}: ${result.status} ${result.message}`);
}
