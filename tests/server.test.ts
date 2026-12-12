import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { pool, q } from "../app/db.server";
import { handleConfig, handleIssue, MIN_TOKEN_AGE_MS } from "../app/lib/storefront.server";
import { addMapping, deleteShopData, saveKlaviyoKey, saveShopOptions, deleteCustomerCodes } from "../app/lib/shops.server";
import { hashEmail } from "../app/lib/codes.server";
import { encrypt, decrypt, signToken } from "../app/lib/crypto.server";
import { storeLocalHourIndex } from "../app/lib/time.server";
import { clearPlanCache } from "../app/lib/billing.server";
import { parseCode, localHourIndex } from "../extensions/decay-discount/src/decay.js";

const SHOP = "test-shop.myshopify.com";
const DISCOUNT = "gid://shopify/DiscountCodeNode/1";

const relConfig = {
  version: 1,
  mode: "relative",
  valueType: "percentage",
  tiers: [
    { value: 50, afterHours: 0 },
    { value: 30, afterHours: 48 },
  ],
  codePrefix: "FK-",
  endsAfterHours: 144,
  appliesTo: "all",
  minimum: { type: "none", value: 0 },
};

// A fake Admin API that behaves like Shopify for the calls we make.
function fakeAdmin(opts: { config?: any; typename?: string; status?: string; failFirstAdds?: number; plan?: string } = {}) {
  const created: string[] = [];
  let failures = opts.failFirstAdds ?? 0;
  const bulk = new Map<string, number>();
  const calls: string[] = [];
  const admin = async (query: string, o?: { variables?: any }) => {
    const v = o?.variables ?? {};
    let data: any;
    if (query.includes("discountNode(")) {
      calls.push("load");
      data = {
        shop: { ianaTimezone: "Europe/Brussels", currencyCode: "EUR" },
        discountNode: {
          id: v.id,
          metafield: opts.config === null ? null : { jsonValue: opts.config ?? relConfig },
          discount: { __typename: opts.typename ?? "DiscountCodeApp", title: "Welcome", status: opts.status ?? "ACTIVE", endsAt: null },
        },
      };
    } else if (query.includes("discountRedeemCodeBulkAdd")) {
      calls.push("add");
      const id = `gid://shopify/DiscountRedeemCodeBulkCreation/${calls.length}`;
      const ok = failures > 0 ? (failures--, 0) : 1;
      if (ok) created.push(v.codes[0].code);
      bulk.set(id, ok);
      data = { discountRedeemCodeBulkAdd: { bulkCreation: { id }, userErrors: [] } };
    } else if (query.includes("discountRedeemCodeBulkCreation")) {
      const imported = bulk.get(v.id) ?? 0;
      data = { discountRedeemCodeBulkCreation: { done: true, importedCount: imported, failedCount: 1 - imported } };
    } else if (query.includes("currentAppInstallation")) {
      data = { currentAppInstallation: { activeSubscriptions: opts.plan ? [{ name: opts.plan, status: "ACTIVE" }] : [] } };
    } else throw new Error("unexpected query " + query.slice(0, 80));
    return new Response(JSON.stringify({ data }));
  };
  return { admin, created, calls };
}

const NOW = new Date("2026-12-04T14:30:00Z").getTime(); // 15:30 in Brussels
const oldToken = () => signToken({ s: SHOP, t: NOW - 10_000 });

async function issue(body: any, admin = fakeAdmin().admin, extra: any = {}) {
  return handleIssue({ shop: SHOP, admin, body: { provider: "klaviyo", formId: "F1", token: oldToken(), ...body }, now: NOW, ...extra });
}

beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to a test Postgres database");
});
beforeEach(async () => {
  await deleteShopData(SHOP);
  await q("DELETE FROM decay_rate");
  clearPlanCache();
  delete process.env.FREE_CODES_PER_MONTH;
  await addMapping(SHOP, "klaviyo", "F1", DISCOUNT);
});
afterAll(async () => {
  await deleteShopData(SHOP);
  await pool.end();
});

describe("crypto", () => {
  it("encrypts and decrypts", () => {
    const blob = encrypt("pk_secret");
    expect(blob).not.toContain("pk_secret");
    expect(decrypt(blob)).toBe("pk_secret");
  });
});

describe("store time", () => {
  it("uses the store's time zone, matching the function's hour scale", () => {
    expect(storeLocalHourIndex("Europe/Brussels", new Date(NOW))).toBe(localHourIndex("2026-12-04", 15));
    expect(storeLocalHourIndex("America/New_York", new Date(NOW))).toBe(localHourIndex("2026-12-04", 9));
  });
});

describe("config endpoint", () => {
  it("returns mapped forms and a token", async () => {
    const r = await handleConfig(SHOP, NOW);
    expect(r.body.forms).toEqual([{ provider: "klaviyo", formId: "F1" }]);
    expect(typeof r.body.token).toBe("string");
    expect(r.body.reveal).toBe(true);
  });
});

describe("issue endpoint", () => {
  it("issues a code stamped with the store-local hour", async () => {
    const fake = fakeAdmin();
    const r = await issue({ email: "Ann@Example.com" }, fake.admin);
    expect(r.status).toBe(200);
    const code = r.body.code as string;
    expect(parseCode(code, "FK-")).toBe(localHourIndex("2026-12-04", 15));
    expect(fake.created).toEqual([code]);
    expect(r.body.value).toBe("50% off");
  });

  it("returns the same code on a repeat request (case-insensitive email), without creating another", async () => {
    const first = await issue({ email: "ann@example.com" });
    const fake = fakeAdmin();
    const second = await issue({ email: " ANN@example.com " }, fake.admin);
    expect(second.body.code).toBe(first.body.code);
    expect(fake.created).toEqual([]);
  });

  it("stores only a hash of the email", async () => {
    await issue({ email: "ann@example.com" });
    const { rows } = await q("SELECT * FROM decay_issued_code WHERE shop = $1", [SHOP]);
    expect(JSON.stringify(rows)).not.toContain("ann@example.com");
    expect(rows[0].email_hash).toBe(hashEmail("ann@example.com"));
  });

  it("retries with a new code when Shopify rejects a duplicate", async () => {
    const fake = fakeAdmin({ failFirstAdds: 1 });
    const r = await issue({ email: "dup@example.com" }, fake.admin);
    expect(r.status).toBe(200);
    expect(fake.calls.filter((c) => c === "add")).toHaveLength(2);
  });

  it("refuses invalid input", async () => {
    expect((await issue({ email: "not-an-email" })).body.error).toBe("invalid_email");
    expect((await issue({ email: "a@b.co", formId: "" })).body.error).toBe("invalid_form");
    expect((await issue({ email: "a@b.co", formId: "UNKNOWN" })).body.error).toBe("form_not_mapped");
  });

  it("refuses missing, forged, foreign or too-fresh tokens", async () => {
    expect((await issue({ email: "a@b.co", token: undefined })).body.error).toBe("invalid_token");
    expect((await issue({ email: "a@b.co", token: oldToken() + "x" })).body.error).toBe("invalid_token");
    expect((await issue({ email: "a@b.co", token: signToken({ s: "other.myshopify.com", t: NOW - 10_000 }) })).body.error).toBe("invalid_token");
    expect((await issue({ email: "a@b.co", token: signToken({ s: SHOP, t: NOW - MIN_TOKEN_AGE_MS + 500 }) })).body.error).toBe("too_fast");
  });

  it("refuses non-Decay, fixed-mode and inactive discounts", async () => {
    expect((await issue({ email: "a@b.co" }, fakeAdmin({ typename: "DiscountCodeBasic" }).admin)).body.error).toBe("notDecay");
    expect((await issue({ email: "b@b.co" }, fakeAdmin({ config: null }).admin)).body.error).toBe("notDecay");
    expect((await issue({ email: "c@b.co" }, fakeAdmin({ config: { ...relConfig, mode: "fixed", tiers: [{ value: 10, startsAt: "2026-12-04T09:00:00" }] } }).admin)).body.error).toBe("notRelative");
    // a fresh page token: each token is good for 3 attempts
    const token = signToken({ s: SHOP, t: NOW - 8_000 });
    expect((await issue({ email: "d@b.co", token }, fakeAdmin({ status: "EXPIRED" }).admin)).body.error).toBe("inactive");
  });

  it("limits codes per page token", async () => {
    const token = oldToken();
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await issue({ email: `t${i}@example.com`, token })).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it("enforces the daily cap", async () => {
    await saveShopOptions(SHOP, { revealOnScreen: true, dailyCodeCap: 1 });
    expect((await issue({ email: "one@example.com" })).status).toBe(200);
    const r = await issue({ email: "two@example.com", token: signToken({ s: SHOP, t: NOW - 9_000 }) });
    expect(r.body.error).toBe("daily_cap");
  });

  it("emails only, without showing the code, when reveal is off", async () => {
    await saveShopOptions(SHOP, { revealOnScreen: false, dailyCodeCap: 500 });
    const r = await issue({ email: "hidden@example.com" });
    expect(r.body).toEqual({ ok: true, emailed: true });
  });

  it("sends the Klaviyo event once, and a Klaviyo failure doesn't break the signup", async () => {
    await saveKlaviyoKey(SHOP, "pk_testkey");
    const sent: any[] = [];
    const fetchImpl = (async (_url: string, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response("{}", { status: 500 });
    }) as any;
    const r = await issue({ email: "k@example.com" }, fakeAdmin().admin, { fetchImpl });
    expect(r.status).toBe(200);
    expect(sent).toHaveLength(1);
    const attrs = sent[0].data.attributes;
    expect(attrs.metric.data.attributes.name).toBe("Decay code issued");
    expect(attrs.properties.code).toBe(r.body.code);
    expect(attrs.profile.data.attributes.email).toBe("k@example.com");
    await issue({ email: "k@example.com" }, fakeAdmin().admin, { fetchImpl });
    expect(sent).toHaveLength(1); // repeat request: no second email
  });

  it("refuses when the app isn't installed", async () => {
    const r = await handleIssue({ shop: SHOP, admin: undefined, body: {}, now: NOW });
    expect(r.status).toBe(401);
  });
});

describe("free plan allowance", () => {
  const tok = (i: number) => signToken({ s: SHOP, t: NOW - 10_000 - i });

  it("issues up to the free limit, then refuses new codes but still returns existing ones", async () => {
    process.env.FREE_CODES_PER_MONTH = "3";
    for (let i = 0; i < 3; i++) expect((await issue({ email: `f${i}@example.com`, token: tok(i) })).status).toBe(200);
    const over = await issue({ email: "f3@example.com", token: tok(3) });
    expect(over.status).toBe(402);
    expect(over.body.error).toBe("freeLimit");
    const again = await issue({ email: "f0@example.com", token: tok(4) });
    expect(again.status).toBe(200); // existing customer still gets their code
  });

  it("a free-named subscription counts as free; a paid plan is unlimited", async () => {
    process.env.FREE_CODES_PER_MONTH = "1";
    expect((await issue({ email: "p0@example.com", token: tok(0) }, fakeAdmin({ plan: "Free" }).admin)).status).toBe(200);
    expect((await issue({ email: "p1@example.com", token: tok(1) }, fakeAdmin({ plan: "Free" }).admin)).status).toBe(402);
    clearPlanCache();
    expect((await issue({ email: "p1@example.com", token: tok(2) }, fakeAdmin({ plan: "Monthly" }).admin)).status).toBe(200);
  });

  it("counts per calendar month", async () => {
    process.env.FREE_CODES_PER_MONTH = "1";
    await q(
      "INSERT INTO decay_shop (shop) VALUES ($1) ON CONFLICT DO NOTHING",
      [SHOP],
    );
    await q("INSERT INTO decay_issued_code (shop, discount_id, email_hash, code, created_at) VALUES ($1, $2, 'old', 'OLD', '2026-11-30T23:00:00Z')", [SHOP, DISCOUNT]);
    expect((await issue({ email: "m@example.com", token: tok(0) })).status).toBe(200);
  });
});

describe("privacy", () => {
  it("customers/redact deletes that customer's rows; shop/redact deletes everything", async () => {
    await issue({ email: "x@example.com" });
    await issue({ email: "y@example.com" });
    expect(await deleteCustomerCodes(SHOP, hashEmail("X@example.com"))).toBe(1);
    await deleteShopData(SHOP);
    const { rows } = await q("SELECT count(*)::int AS n FROM decay_form_mapping WHERE shop = $1", [SHOP]);
    expect(rows[0].n).toBe(0);
  });
});

import { shouldAskForReview } from "../app/lib/shops.server";
describe("review request", () => {
  const base = { shop: "x", klaviyoConnected: false, klaviyoTestedAt: null, revealOnScreen: true, dailyCodeCap: 500, embedSeenAt: null, reviewPromptAt: null, reviewPromptResult: null } as any;
  it("waits until a Decay code has been used", () => {
    expect(shouldAskForReview(base, 0)).toBe(false);
    expect(shouldAskForReview(base, 1)).toBe(true);
  });
  it("never asks again after a review or when the merchant can't review", () => {
    expect(shouldAskForReview({ ...base, reviewPromptResult: "success", reviewPromptAt: new Date(0) }, 5)).toBe(false);
    expect(shouldAskForReview({ ...base, reviewPromptResult: "already-reviewed", reviewPromptAt: new Date(0) }, 5)).toBe(false);
  });
  it("waits 60 days after Shopify's own limit stopped it", () => {
    const now = Date.now();
    expect(shouldAskForReview({ ...base, reviewPromptResult: "cooldown-period", reviewPromptAt: new Date(now - 10 * 86400_000) }, 5, now)).toBe(false);
    expect(shouldAskForReview({ ...base, reviewPromptResult: "cooldown-period", reviewPromptAt: new Date(now - 61 * 86400_000) }, 5, now)).toBe(true);
  });
});
