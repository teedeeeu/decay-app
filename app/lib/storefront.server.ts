// Storefront endpoints, reached through the Shopify App Proxy:
//   GET  https://<shop>/apps/decay/config  → forms to watch + a signed page token
//   POST https://<shop>/apps/decay/issue   → returns (or emails) the customer's code
// Shopify signs every proxied request, so the shop is verified without CORS or
// a domain list. Abuse brakes, in order:
//   1. a signed page token that must be at least MIN_TOKEN_AGE_MS old (bots
//      that post straight away fail) and is valid for a limited number of codes;
//   2. one code per email per discount (repeat requests return the same code);
//   3. per-email and per-shop burst limits;
//   4. a per-shop daily cap the merchant sets.
// Billing: without a paid plan, a shop gets FREE_CODES_PER_MONTH new codes a
// month (billing.server.ts); repeat requests always get the existing code.
import { signToken, verifyToken } from "./crypto.server";
import { firstStepLabel, issueCode, IssueError, type AdminGraphql } from "./codes.server";
import { codesIssuedSince, findMapping, getShopSettings, listMappings, markEmbedSeen } from "./shops.server";
import { hit } from "./ratelimit.server";
import { freeCodesPerMonth, getPlan, startOfMonthUTC } from "./billing.server";

export const MIN_TOKEN_AGE_MS = 2_000;
export const MAX_TOKEN_AGE_MS = 6 * 60 * 60 * 1000;
const CODES_PER_TOKEN = 3;
const NEW_CODES_PER_SHOP_PER_MINUTE = 60;
const REQUESTS_PER_EMAIL_PER_HOUR = 5;

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{2,}$/;

type Json = Record<string, unknown>;
export type HandlerResult = { status: number; body: Json };

export async function handleConfig(shop: string, now = Date.now()): Promise<HandlerResult> {
  const [settings, mappings] = await Promise.all([getShopSettings(shop), listMappings(shop)]);
  await markEmbedSeen(shop).catch(() => {});
  return {
    status: 200,
    body: {
      token: signToken({ s: shop, t: now }),
      reveal: settings.revealOnScreen,
      forms: mappings.map((m) => ({ provider: m.provider, formId: m.formId })),
    },
  };
}

export async function handleIssue(params: {
  shop: string;
  admin: AdminGraphql | undefined;
  body: any;
  now?: number;
  fetchImpl?: typeof fetch;
}): Promise<HandlerResult> {
  const { shop, admin, body } = params;
  const now = params.now ?? Date.now();
  const fail = (status: number, error: string): HandlerResult => ({ status, body: { ok: false, error } });

  if (!admin) return fail(401, "app_not_installed");

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const provider = typeof body?.provider === "string" ? body.provider : "";
  const formId = typeof body?.formId === "string" ? body.formId : "";
  if (!EMAIL.test(email) || email.length > 254) return fail(400, "invalid_email");
  if (!provider || !formId) return fail(400, "invalid_form");

  const token = verifyToken<{ s: string; t: number }>(body?.token);
  if (!token || token.s !== shop) return fail(403, "invalid_token");
  const age = now - token.t;
  if (age < MIN_TOKEN_AGE_MS) return fail(429, "too_fast");
  if (age > MAX_TOKEN_AGE_MS) return fail(403, "token_expired");

  const discountId = await findMapping(shop, provider, formId);
  if (!discountId) return fail(404, "form_not_mapped");

  const nowDate = new Date(now);
  if (!(await hit(`email:${shop}:${email}`, REQUESTS_PER_EMAIL_PER_HOUR, 3600, nowDate))) return fail(429, "rate_limited");
  if (!(await hit(`tok:${shop}:${String(body.token).slice(-24)}`, CODES_PER_TOKEN, 6 * 3600, nowDate))) {
    return fail(429, "rate_limited");
  }

  const settings = await getShopSettings(shop);
  const startOfDay = new Date(nowDate);
  startOfDay.setUTCHours(0, 0, 0, 0);
  if ((await codesIssuedSince(shop, startOfDay)) >= settings.dailyCodeCap) return fail(429, "daily_cap");
  if (!(await hit(`shop:${shop}`, NEW_CODES_PER_SHOP_PER_MINUTE, 60, nowDate))) return fail(429, "rate_limited");

  try {
    const result = await issueCode({
      admin,
      shop,
      discountId,
      email,
      now: nowDate,
      fetchImpl: params.fetchImpl,
      beforeCreate: async () => {
        if ((await getPlan(admin, shop, now)).paid) return;
        if ((await codesIssuedSince(shop, startOfMonthUTC(nowDate))) >= freeCodesPerMonth()) {
          throw new IssueError("freeLimit", "Free plan limit reached for this month");
        }
      },
    });
    return {
      status: 200,
      body: settings.revealOnScreen
        ? { ok: true, code: result.code, value: firstStepLabel(result.discount.config, result.currency) }
        : { ok: true, emailed: true },
    };
  } catch (err) {
    if (err instanceof IssueError) {
      console.warn(`[decay] issue refused for ${shop}: ${err.code} ${err.message}`);
      return fail(err.code === "createFailed" ? 502 : err.code === "freeLimit" ? 402 : 409, err.code);
    }
    console.error(`[decay] issue failed for ${shop}`, err);
    return fail(500, "server_error");
  }
}
