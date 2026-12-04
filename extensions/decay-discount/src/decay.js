// Decay – pure logic shared by the discount function, the settings block and
// the app server. No dependencies, no Intl, no Date.now(): the function runs
// in Javy, where the only trustworthy clock is Shopify's `shop.localTime`.

export const CONFIG_VERSION = 1;
export const MAX_FIXED_TIERS = 6; // one dateTimeAfter per tier fits the cost budget
export const MAX_RELATIVE_TIERS = 10;
export const FAR_FUTURE = "2999-12-31T00:00:00"; // value for unused tier slots
export const BLOCK_HOURS = 2; // relative mode resolution (11 timeAfter checks)

// Subtracted from the elapsed hours so a tier never switches or expires early:
// 1 h because the code stores the creation hour rounded down, and 1 h for a
// daylight-saving night (local hour numbers skip an hour in spring).
export const SAFETY_HOURS = 2;
// Accepted gap between the code service's clock and Shopify's before a code is
// treated as "from the future".
const FUTURE_TOLERANCE_HOURS = 2;

// ---------------------------------------------------------------------------
// Code format: PREFIX + 5 base32 chars (creation hour) + 5 random base32 chars
// ---------------------------------------------------------------------------

export const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford, no I L O U
export const HOUR_DIGITS = 5;
export const RANDOM_DIGITS = 5;
export const PREFIX_PATTERN = /^[A-Z0-9-]{0,10}$/;

// Store-local hours since 2026-01-01 00:00. Uses calendar days, not real
// elapsed time, so it matches what shop.localTime reports.
const EPOCH_DAYS = daysFromCivil(2026, 1, 1);

export function daysFromCivil(y, m, d) {
  // Howard Hinnant's algorithm; exact for the proleptic Gregorian calendar.
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function localHourIndex(dateStr, hour) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || "");
  if (!m) return null;
  const days = daysFromCivil(Number(m[1]), Number(m[2]), Number(m[3])) - EPOCH_DAYS;
  return days * 24 + hour;
}

export function encodeBase32(n, digits) {
  if (!Number.isInteger(n) || n < 0 || n >= 32 ** digits) return null;
  let out = "";
  for (let i = 0; i < digits; i++) {
    out = ALPHABET[n % 32] + out;
    n = Math.floor(n / 32);
  }
  return out;
}

export function decodeBase32(str) {
  let n = 0;
  for (const ch of str) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    n = n * 32 + v;
  }
  return n;
}

/** randomBytes: array-like of at least RANDOM_DIGITS bytes (0–255). */
export function makeCode(prefix, hourIndex, randomBytes) {
  const hour = encodeBase32(hourIndex, HOUR_DIGITS);
  if (hour === null) throw new Error("hour index out of range");
  let rand = "";
  // 256 is a multiple of 32, so byte % 32 is unbiased.
  for (let i = 0; i < RANDOM_DIGITS; i++) rand += ALPHABET[randomBytes[i] % 32];
  return `${prefix}${hour}${rand}`;
}

/** Returns the creation hour index, or null if the code isn't a Decay code for this prefix. */
export function parseCode(code, prefix) {
  if (typeof code !== "string") return null;
  const c = code.trim().toUpperCase();
  const p = (prefix || "").toUpperCase();
  if (!c.startsWith(p)) return null;
  const body = c.slice(p.length);
  if (body.length !== HOUR_DIGITS + RANDOM_DIGITS) return null;
  for (const ch of body) if (ALPHABET.indexOf(ch) < 0) return null;
  return decodeBase32(body.slice(0, HOUR_DIGITS));
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

/**
 * Returns a list of problems. Empty list = valid. Each problem is
 * {field, message} with an English message (the settings UI maps `code`s to
 * translations).
 */
export function validateConfig(cfg) {
  const errors = [];
  const add = (code, field, extra = {}) => errors.push({ code, field, ...extra });

  if (!cfg || typeof cfg !== "object") {
    add("missing", "config");
    return errors;
  }
  if (cfg.mode !== "fixed" && cfg.mode !== "relative") add("invalidMode", "mode");
  if (cfg.valueType !== "percentage" && cfg.valueType !== "amount") add("invalidValueType", "valueType");

  const tiers = Array.isArray(cfg.tiers) ? cfg.tiers : [];
  const max = cfg.mode === "fixed" ? MAX_FIXED_TIERS : MAX_RELATIVE_TIERS;
  if (tiers.length === 0) add("noTiers", "tiers");
  if (tiers.length > max) add("tooManyTiers", "tiers", { max });

  const seen = new Set();
  tiers.forEach((t, i) => {
    const v = tierValue(t);
    if (!(v > 0)) add("invalidValue", `tiers.${i}.value`);
    else if (cfg.valueType === "percentage" && v > 100) add("invalidValue", `tiers.${i}.value`);
    if (cfg.mode === "fixed") {
      if (!DATETIME_PATTERN.test(t?.startsAt || "")) add("invalidStart", `tiers.${i}.startsAt`);
      else if (seen.has(t.startsAt)) add("duplicateStart", `tiers.${i}.startsAt`);
      else seen.add(t.startsAt);
    } else if (cfg.mode === "relative") {
      if (!Number.isInteger(t?.afterHours) || t.afterHours < 0) add("invalidAfterHours", `tiers.${i}.afterHours`);
      else if (seen.has(t.afterHours)) add("duplicateStart", `tiers.${i}.afterHours`);
      else seen.add(t.afterHours);
    }
  });

  if (cfg.mode === "relative") {
    if (!PREFIX_PATTERN.test(cfg.codePrefix ?? "")) add("invalidPrefix", "codePrefix");
    if (!Number.isInteger(cfg.endsAfterHours) || cfg.endsAfterHours < 0) add("invalidEndsAfter", "endsAfterHours");
  }

  if (!["all", "collections", "products"].includes(cfg.appliesTo)) add("invalidAppliesTo", "appliesTo");
  if (cfg.appliesTo === "collections" && !(cfg.collectionIds?.length > 0)) add("noCollections", "collectionIds");
  if (cfg.appliesTo === "collections" && cfg.collectionIds?.length > 100) add("tooManyCollections", "collectionIds");
  if (cfg.appliesTo === "products" && !(cfg.productIds?.length > 0)) add("noProducts", "productIds");

  const min = cfg.minimum || { type: "none" };
  if (!["none", "subtotal", "quantity"].includes(min.type)) add("invalidMinimum", "minimum");
  if (min.type !== "none" && !(Number(min.value) > 0)) add("invalidMinimum", "minimum.value");

  return errors;
}

/** Warnings don't block saving. */
/**
 * Editor-only check: relative mode works in BLOCK_HOURS (2-hour) steps, so step
 * starts and "Code valid for" must be even. Kept out of validateConfig so
 * discounts saved before this rule keep running at checkout.
 */
export function blockErrors(cfg) {
  if (cfg?.mode !== "relative") return [];
  const out = [];
  (cfg.tiers || []).forEach((t, i) => {
    if (Number.isInteger(t?.afterHours) && t.afterHours % BLOCK_HOURS !== 0)
      out.push({ code: "oddHours", field: `tiers.${i}.afterHours` });
  });
  if (Number.isInteger(cfg.endsAfterHours) && cfg.endsAfterHours % BLOCK_HOURS !== 0)
    out.push({ code: "oddEndsAfter", field: "endsAfterHours" });
  return out;
}

/** Rounds hours up to the next 2-hour step (never earlier than asked). */
export function roundUpToBlock(hours) {
  const n = Math.max(0, Math.ceil(Number(hours)));
  if (!Number.isFinite(n)) return hours;
  return Math.ceil(n / BLOCK_HOURS) * BLOCK_HOURS;
}

export function configWarnings(cfg) {
  const warnings = [];
  const sorted = sortedTiers(cfg);
  for (let i = 1; i < sorted.length; i++) {
    if (tierValue(sorted[i]) >= tierValue(sorted[i - 1])) {
      warnings.push({ code: "notDecreasing", index: i });
      break;
    }
  }
  if (cfg?.mode === "relative" && sorted.length && sorted[0].afterHours !== 0) {
    warnings.push({ code: "firstTierNotZero" });
  }
  if (cfg?.mode === "relative" && cfg.endsAfterHours > 0 && sorted.some((t) => t.afterHours >= cfg.endsAfterHours)) {
    warnings.push({ code: "tierAfterExpiry" });
  }
  return warnings;
}

export function tierValue(t) {
  // v0 configs used `percentage`.
  return Number(t?.value ?? t?.percentage);
}

export function sortedTiers(cfg) {
  const tiers = Array.isArray(cfg?.tiers) ? [...cfg.tiers] : [];
  if (cfg?.mode === "fixed") return tiers.sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0));
  return tiers.sort((a, b) => a.afterHours - b.afterHours);
}

/** The `$app:decay-input` metafield: input variables for the function query. */
export function buildInputVariables(cfg) {
  const vars = {};
  for (let i = 1; i <= MAX_FIXED_TIERS; i++) {
    const t = cfg?.mode === "fixed" ? cfg.tiers?.[i - 1] : null;
    vars[`t${i}`] = t?.startsAt || FAR_FUTURE;
  }
  vars.collectionIds = cfg?.appliesTo === "collections" ? (cfg.collectionIds || []).slice(0, 100) : [];
  return vars;
}

// ---------------------------------------------------------------------------
// Tier selection
// ---------------------------------------------------------------------------

/** reached[i] is true when tier i's start time has passed. */
export function pickFixedTier(cfg, reached) {
  let best = null;
  (cfg.tiers || []).forEach((t, i) => {
    if (i >= MAX_FIXED_TIERS || !reached[i]) return;
    if (!best || t.startsAt > best.startsAt) best = t;
  });
  return best;
}

/** nowHour: start of the current 2-hour block; issueHour: hour the code was created. */
export function pickRelativeTier(cfg, nowHour, issueHour) {
  if (nowHour === null || issueHour === null) return null;
  if (nowHour + FUTURE_TOLERANCE_HOURS < issueHour) return null; // code from the future
  const elapsed = nowHour - issueHour - SAFETY_HOURS;
  if (cfg.endsAfterHours > 0 && elapsed >= cfg.endsAfterHours) return null; // expired
  const e = Math.max(elapsed, 0);
  let best = null;
  for (const t of cfg.tiers || []) {
    if (t.afterHours <= e && (!best || t.afterHours > best.afterHours)) best = t;
  }
  return best;
}

/** Start hour (0, 2 … 22) of the current 2-hour block, from the timeAfter flags. */
export function currentBlockHour(localTime) {
  let h = 0;
  for (let x = 2; x <= 22; x += 2) {
    if (localTime[`h${String(x).padStart(2, "0")}`]) h = x;
  }
  return h;
}

// ---------------------------------------------------------------------------
// The function body
// ---------------------------------------------------------------------------

const EMPTY = { operations: [] };

export function round2(n) {
  return Math.round(n * 100) / 100;
}

export function run(input) {
  const cfg = input?.discount?.metafield?.jsonValue;
  if (!cfg || validateConfig(cfg).length) return EMPTY;
  const localTime = input.shop?.localTime;
  if (!localTime) return EMPTY;

  let tier;
  if (cfg.mode === "fixed") {
    const reached = [];
    for (let i = 1; i <= MAX_FIXED_TIERS; i++) reached.push(localTime[`t${i}`] === true);
    tier = pickFixedTier(cfg, reached);
  } else {
    const issueHour = parseCode(input.triggeringDiscountCode, cfg.codePrefix);
    if (issueHour === null) return EMPTY;
    const nowHour = localHourIndex(localTime.date, currentBlockHour(localTime));
    tier = pickRelativeTier(cfg, nowHour, issueHour);
  }
  if (!tier) return EMPTY;

  const productIds = new Set(cfg.productIds || []);
  const eligible = (input.cart?.lines || []).filter((line) => {
    const product = line.merchandise?.product;
    if (!product) return false; // gift cards, custom items
    if (cfg.appliesTo === "collections") return product.inAnyCollection === true;
    if (cfg.appliesTo === "products") return productIds.has(product.id);
    return true;
  });
  if (!eligible.length) return EMPTY;

  const rate = Number(input.presentmentCurrencyRate) || 1;
  const min = cfg.minimum || { type: "none" };
  if (min.type === "subtotal") {
    const subtotal = eligible.reduce((s, l) => s + Number(l.cost?.subtotalAmount?.amount || 0), 0);
    if (subtotal < Number(min.value) * rate) return EMPTY;
  } else if (min.type === "quantity") {
    const qty = eligible.reduce((s, l) => s + (l.quantity || 0), 0);
    if (qty < Number(min.value)) return EMPTY;
  }

  const v = tierValue(tier);
  const value =
    cfg.valueType === "percentage"
      ? { percentage: { value: Math.min(v, 100) } }
      : { fixedAmount: { amount: round2(v * rate), appliesToEachItem: false } };

  return {
    operations: [
      {
        productDiscountsAdd: {
          candidates: [{ targets: eligible.map((l) => ({ cartLine: { id: l.id } })), value }],
          selectionStrategy: "FIRST",
        },
      },
    ],
  };
}
