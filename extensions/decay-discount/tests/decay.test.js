import { describe, it, expect } from "vitest";
import {
  blockErrors,
  roundUpToBlock,
  run,
  makeCode,
  parseCode,
  localHourIndex,
  encodeBase32,
  decodeBase32,
  pickRelativeTier,
  pickFixedTier,
  validateConfig,
  configWarnings,
  buildInputVariables,
  currentBlockHour,
  FAR_FUTURE,
  SAFETY_HOURS,
} from "../src/decay.js";

// ---------- helpers ----------

const fixedCfg = (over = {}) => ({
  version: 1,
  mode: "fixed",
  valueType: "percentage",
  tiers: [
    { value: 30, startsAt: "2026-12-04T09:00:00" },
    { value: 20, startsAt: "2026-12-05T09:00:00" },
    { value: 10, startsAt: "2026-12-06T09:00:00" },
  ],
  appliesTo: "all",
  minimum: { type: "none", value: 0 },
  ...over,
});

const relCfg = (over = {}) => ({
  version: 1,
  mode: "relative",
  valueType: "percentage",
  tiers: [
    { value: 50, afterHours: 0 },
    { value: 30, afterHours: 48 },
    { value: 10, afterHours: 96 },
  ],
  codePrefix: "FK-",
  endsAfterHours: 144,
  appliesTo: "all",
  minimum: { type: "none", value: 0 },
  ...over,
});

const line = (id, amount, { qty = 1, productId = "gid://shopify/Product/1", inColl = false } = {}) => ({
  id: `gid://shopify/CartLine/${id}`,
  quantity: qty,
  cost: { subtotalAmount: { amount: String(amount) } },
  merchandise: { product: { id: productId, inAnyCollection: inColl } },
});

// localTime for a store-local date and hour; t1..t6 flags from a list of "reached" booleans
function localTime(date, hour, reached = []) {
  const lt = { date };
  for (let x = 2; x <= 22; x += 2) lt[`h${String(x).padStart(2, "0")}`] = hour >= x;
  for (let i = 1; i <= 6; i++) lt[`t${i}`] = reached[i - 1] === true;
  return lt;
}

function input({ cfg, lines = [line(1, 100)], date = "2026-12-04", hour = 12, reached = [], code = null, rate = "1.0" }) {
  return {
    cart: { lines },
    discount: { metafield: cfg === undefined ? null : { jsonValue: cfg } },
    presentmentCurrencyRate: rate,
    triggeringDiscountCode: code,
    shop: { localTime: localTime(date, hour, reached) },
  };
}

const value = (out) => out.operations[0]?.productDiscountsAdd.candidates[0].value;
const bytes = [1, 2, 3, 4, 5];

// ---------- code format ----------

describe("code format", () => {
  it("round-trips the creation hour", () => {
    for (const h of [0, 1, 23, 8000, 31 * 24 + 5, 32 ** 5 - 1]) {
      const code = makeCode("FK-", h, bytes);
      expect(parseCode(code, "FK-")).toBe(h);
    }
  });

  it("is case-insensitive and trims", () => {
    const code = makeCode("FK-", 1234, bytes);
    expect(parseCode(`  ${code.toLowerCase()} `, "fk-")).toBe(1234);
  });

  it("rejects wrong prefix, length or characters", () => {
    const code = makeCode("FK-", 1234, bytes);
    expect(parseCode(code, "XX-")).toBeNull();
    expect(parseCode(code + "A", "FK-")).toBeNull();
    expect(parseCode(code.slice(0, -1), "FK-")).toBeNull();
    expect(parseCode("FK-0000I00000", "FK-")).toBeNull(); // I is not in the alphabet
    expect(parseCode(null, "FK-")).toBeNull();
  });

  it("works with an empty prefix", () => {
    const code = makeCode("", 42, bytes);
    expect(code).toHaveLength(10);
    expect(parseCode(code, "")).toBe(42);
  });

  it("base32 rejects out-of-range values", () => {
    expect(encodeBase32(-1, 5)).toBeNull();
    expect(encodeBase32(32 ** 5, 5)).toBeNull();
    expect(decodeBase32("00010")).toBe(32);
  });

  it("local hour index counts calendar hours since 2026-01-01", () => {
    expect(localHourIndex("2026-01-01", 0)).toBe(0);
    expect(localHourIndex("2026-01-02", 3)).toBe(27);
    expect(localHourIndex("2027-01-01", 0)).toBe(365 * 24);
    expect(localHourIndex("2028-03-01", 0) - localHourIndex("2028-02-28", 0)).toBe(48); // leap year
    expect(localHourIndex("nonsense", 0)).toBeNull();
  });
});

// ---------- fixed mode ----------

describe("fixed mode", () => {
  it("gives nothing before the first tier", () => {
    expect(run(input({ cfg: fixedCfg(), reached: [] }))).toEqual({ operations: [] });
  });

  it("picks the latest reached tier at each boundary", () => {
    expect(value(run(input({ cfg: fixedCfg(), reached: [true] })))).toEqual({ percentage: { value: 30 } });
    expect(value(run(input({ cfg: fixedCfg(), reached: [true, true] })))).toEqual({ percentage: { value: 20 } });
    expect(value(run(input({ cfg: fixedCfg(), reached: [true, true, true] })))).toEqual({ percentage: { value: 10 } });
  });

  it("is robust to unsorted tiers", () => {
    const cfg = fixedCfg({
      tiers: [
        { value: 10, startsAt: "2026-12-06T09:00:00" },
        { value: 30, startsAt: "2026-12-04T09:00:00" },
        { value: 20, startsAt: "2026-12-05T09:00:00" },
      ],
    });
    // t1 (Dec 6) not reached, t2 (Dec 4) and t3 (Dec 5) reached
    expect(pickFixedTier(cfg, [false, true, true]).value).toBe(20);
  });

  it("reads the legacy `percentage` key", () => {
    const cfg = fixedCfg({ tiers: [{ percentage: 25, startsAt: "2026-12-04T09:00:00" }] });
    expect(value(run(input({ cfg, reached: [true] })))).toEqual({ percentage: { value: 25 } });
  });

  it("builds input variables with far-future padding", () => {
    const vars = buildInputVariables(fixedCfg());
    expect(vars.t1).toBe("2026-12-04T09:00:00");
    expect(vars.t4).toBe(FAR_FUTURE);
    expect(vars.t6).toBe(FAR_FUTURE);
    expect(vars.collectionIds).toEqual([]);
  });

  it("relative configs get all slots padded", () => {
    const vars = buildInputVariables(relCfg());
    for (let i = 1; i <= 6; i++) expect(vars[`t${i}`]).toBe(FAR_FUTURE);
  });
});

// ---------- relative mode ----------

describe("relative mode", () => {
  const cfg = relCfg();
  // A code created at 2026-12-04 15:xx store time
  const issue = localHourIndex("2026-12-04", 15);

  it("a code made in the second hour of a 2-hour block works right away (regression)", () => {
    // Created 15:30; the clock reports the 14:00 block.
    const code = makeCode("FK-", issue, bytes);
    const out = run(input({ cfg, code, date: "2026-12-04", hour: 15 }));
    expect(value(out)).toEqual({ percentage: { value: 50 } });
  });

  it("never switches tier early", () => {
    // Exhaustively: for every creation hour in a day and every later block, the
    // tier chosen must never be one whose afterHours exceeds the real elapsed
    // hours (lower bound: block start minus creation hour minus 1).
    for (let h = 0; h < 24; h++) {
      const created = localHourIndex("2026-12-04", h);
      for (let now = created - 2; now < created + 200; now++) {
        if (now % 2 !== 0) continue; // block starts are even
        const tier = pickRelativeTier(cfg, now, created);
        const minRealElapsed = now - (created + 1);
        if (tier) expect(tier.afterHours).toBeLessThanOrEqual(Math.max(minRealElapsed - 1, 0)); // -1 for DST
      }
    }
  });

  it("switches within SAFETY_HOURS + 2 h after the boundary", () => {
    for (let h = 0; h < 24; h++) {
      const created = localHourIndex("2026-12-04", h);
      // first even block at which 48 h tier applies
      let first = null;
      for (let now = created; now < created + 100; now++) {
        if (now % 2 === 0 && pickRelativeTier(cfg, now, created)?.afterHours === 48) {
          first = now;
          break;
        }
      }
      expect(first - created).toBeGreaterThanOrEqual(48 + SAFETY_HOURS);
      expect(first - created).toBeLessThanOrEqual(48 + SAFETY_HOURS + 1);
    }
  });

  it("never expires early, and does expire", () => {
    for (let h = 0; h < 24; h++) {
      const created = localHourIndex("2026-12-04", h);
      for (let now = created; now < created + 160; now += 1) {
        if (now % 2 !== 0) continue;
        const realElapsedMax = now + 2 - created; // upper bound of real elapsed in this block
        const tier = pickRelativeTier(cfg, now, created);
        if (now - (created + 1) - 1 < 144) expect(tier).not.toBeNull();
        if (realElapsedMax > 144 + SAFETY_HOURS + 3) expect(tier).toBeNull();
      }
    }
  });

  it("endsAfterHours 0 means never expires", () => {
    const c = relCfg({ endsAfterHours: 0 });
    expect(pickRelativeTier(c, issue + 10000, issue).value).toBe(10);
  });

  it("rejects codes from the future", () => {
    expect(pickRelativeTier(cfg, issue - 10, issue)).toBeNull();
  });

  it("tolerates small clock skew between service and Shopify", () => {
    // Service already in the 16:00 hour, Shopify still in the 14:00 block
    expect(pickRelativeTier(cfg, localHourIndex("2026-12-04", 14), localHourIndex("2026-12-04", 16))).not.toBeNull();
  });

  it("crosses midnight correctly", () => {
    const created = localHourIndex("2026-12-04", 23);
    const code = makeCode("FK-", created, bytes);
    const out = run(input({ cfg, code, date: "2026-12-05", hour: 1 }));
    expect(value(out)).toEqual({ percentage: { value: 50 } });
  });

  it("gives nothing for a missing, foreign or unreadable code", () => {
    expect(run(input({ cfg, code: null }))).toEqual({ operations: [] });
    expect(run(input({ cfg, code: "EARLYBIRD" }))).toEqual({ operations: [] });
    expect(run(input({ cfg, code: "FK-!!!!!!!!!!" }))).toEqual({ operations: [] });
  });

  it("block hour comes from timeAfter flags", () => {
    expect(currentBlockHour(localTime("2026-12-04", 0))).toBe(0);
    expect(currentBlockHour(localTime("2026-12-04", 1))).toBe(0);
    expect(currentBlockHour(localTime("2026-12-04", 15))).toBe(14);
    expect(currentBlockHour(localTime("2026-12-04", 23))).toBe(22);
  });
});

// ---------- eligibility, minimums, amounts ----------

describe("eligibility and output", () => {
  const reached = [true];

  it("targets all product lines and skips non-product lines", () => {
    const lines = [line(1, 50), line(2, 20), { id: "gid://shopify/CartLine/3", quantity: 1, cost: { subtotalAmount: { amount: "5" } }, merchandise: {} }];
    const out = run(input({ cfg: fixedCfg(), lines, reached }));
    const op = out.operations[0].productDiscountsAdd;
    expect(op.selectionStrategy).toBe("FIRST");
    expect(op.candidates[0].targets.map((t) => t.cartLine.id)).toEqual(["gid://shopify/CartLine/1", "gid://shopify/CartLine/2"]);
  });

  it("filters by collection", () => {
    const cfg = fixedCfg({ appliesTo: "collections", collectionIds: ["gid://shopify/Collection/9"] });
    const lines = [line(1, 50, { inColl: true }), line(2, 20)];
    const out = run(input({ cfg, lines, reached }));
    expect(out.operations[0].productDiscountsAdd.candidates[0].targets).toHaveLength(1);
    expect(buildInputVariables(cfg).collectionIds).toEqual(["gid://shopify/Collection/9"]);
  });

  it("filters by product", () => {
    const cfg = fixedCfg({ appliesTo: "products", productIds: ["gid://shopify/Product/2"] });
    const lines = [line(1, 50), line(2, 20, { productId: "gid://shopify/Product/2" })];
    const out = run(input({ cfg, lines, reached }));
    expect(out.operations[0].productDiscountsAdd.candidates[0].targets[0].cartLine.id).toBe("gid://shopify/CartLine/2");
  });

  it("returns nothing when no line is eligible", () => {
    const cfg = fixedCfg({ appliesTo: "products", productIds: ["gid://shopify/Product/99"] });
    expect(run(input({ cfg, reached }))).toEqual({ operations: [] });
  });

  it("applies a subtotal minimum over eligible lines, converted to presentment currency", () => {
    const cfg = fixedCfg({ minimum: { type: "subtotal", value: 100 } });
    expect(run(input({ cfg, lines: [line(1, 99)], reached })).operations).toHaveLength(0);
    expect(run(input({ cfg, lines: [line(1, 100)], reached })).operations).toHaveLength(1);
    // rate 1.1: minimum becomes 110 in presentment currency
    expect(run(input({ cfg, lines: [line(1, 105)], reached, rate: "1.1" })).operations).toHaveLength(0);
  });

  it("applies a quantity minimum", () => {
    const cfg = fixedCfg({ minimum: { type: "quantity", value: 3 } });
    expect(run(input({ cfg, lines: [line(1, 10, { qty: 2 })], reached })).operations).toHaveLength(0);
    expect(run(input({ cfg, lines: [line(1, 10, { qty: 2 }), line(2, 10)], reached })).operations).toHaveLength(1);
  });

  it("converts fixed amounts to presentment currency, rounded to cents", () => {
    const cfg = fixedCfg({ valueType: "amount", tiers: [{ value: 10, startsAt: "2026-12-04T09:00:00" }] });
    expect(value(run(input({ cfg, reached, rate: "1.0" })))).toEqual({ fixedAmount: { amount: 10, appliesToEachItem: false } });
    expect(value(run(input({ cfg, reached, rate: "1.08345" })))).toEqual({ fixedAmount: { amount: 10.83, appliesToEachItem: false } });
  });

  it("returns nothing when the config is missing or invalid", () => {
    expect(run(input({ cfg: undefined, reached }))).toEqual({ operations: [] });
    expect(run(input({ cfg: { mode: "fixed" }, reached }))).toEqual({ operations: [] });
    expect(run(input({ cfg: fixedCfg({ tiers: [{ value: 150, startsAt: "2026-12-04T09:00:00" }] }), reached }))).toEqual({ operations: [] });
  });
});

// ---------- validation ----------

describe("validation", () => {
  it("accepts good configs", () => {
    expect(validateConfig(fixedCfg())).toEqual([]);
    expect(validateConfig(relCfg())).toEqual([]);
  });

  it("flags invalid values", () => {
    const codes = (cfg) => validateConfig(cfg).map((e) => e.code);
    expect(codes(fixedCfg({ tiers: [] }))).toContain("noTiers");
    expect(codes(fixedCfg({ tiers: Array.from({ length: 7 }, (_, i) => ({ value: 10, startsAt: `2026-12-0${i + 1}T09:00:00` })) }))).toContain("tooManyTiers");
    expect(codes(fixedCfg({ tiers: [{ value: 0, startsAt: "2026-12-04T09:00:00" }] }))).toContain("invalidValue");
    expect(codes(fixedCfg({ tiers: [{ value: 10, startsAt: "2026-12-04 09:00" }] }))).toContain("invalidStart");
    expect(codes(fixedCfg({ tiers: [{ value: 10, startsAt: "2026-12-04T09:00:00" }, { value: 5, startsAt: "2026-12-04T09:00:00" }] }))).toContain("duplicateStart");
    expect(codes(relCfg({ codePrefix: "fk_" }))).toContain("invalidPrefix");
    expect(codes(relCfg({ codePrefix: "TOOLONGPREFIX" }))).toContain("invalidPrefix");
    expect(codes(relCfg({ tiers: [{ value: 10, afterHours: 1.5 }] }))).toContain("invalidAfterHours");
    expect(codes(fixedCfg({ appliesTo: "collections", collectionIds: [] }))).toContain("noCollections");
    expect(codes(fixedCfg({ minimum: { type: "subtotal", value: 0 } }))).toContain("invalidMinimum");
  });

  it("warns when a tier isn't lower than the one before", () => {
    const cfg = fixedCfg({
      tiers: [
        { value: 10, startsAt: "2026-12-04T09:00:00" },
        { value: 20, startsAt: "2026-12-05T09:00:00" },
      ],
    });
    expect(configWarnings(cfg).map((w) => w.code)).toContain("notDecreasing");
    expect(configWarnings(fixedCfg())).toEqual([]);
  });

  it("warns about relative setups that confuse customers", () => {
    expect(configWarnings(relCfg({ tiers: [{ value: 10, afterHours: 5 }] })).map((w) => w.code)).toContain("firstTierNotZero");
    expect(configWarnings(relCfg({ endsAfterHours: 48 })).map((w) => w.code)).toContain("tierAfterExpiry");
  });
});

describe("2-hour steps in the editor", () => {
  it("rounds odd hours up, never down", () => {
    expect(roundUpToBlock(0)).toBe(0);
    expect(roundUpToBlock(1)).toBe(2);
    expect(roundUpToBlock(45)).toBe(46);
    expect(roundUpToBlock("96")).toBe(96);
  });
  it("flags odd step starts and odd expiry in relative mode only", () => {
    const cfg = { mode: "relative", endsAfterHours: 7, tiers: [{ afterHours: 0 }, { afterHours: 45 }] };
    expect(blockErrors(cfg).map((e) => e.code)).toEqual(["oddHours", "oddEndsAfter"]);
    expect(blockErrors({ ...cfg, mode: "fixed" })).toEqual([]);
    expect(blockErrors({ mode: "relative", endsAfterHours: 0, tiers: [{ afterHours: 48 }] })).toEqual([]);
  });
});
