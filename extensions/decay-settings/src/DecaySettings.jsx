import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import {
  validateConfig,
  blockErrors,
  roundUpToBlock,
  configWarnings,
  buildInputVariables,
  sortedTiers,
  MAX_FIXED_TIERS,
  MAX_RELATIVE_TIERS,
  CONFIG_VERSION,
} from "../../decay-discount/src/decay.js";

export default async () => {
  render(<App />, document.body);
};

// ---------------------------------------------------------------------------
// Form state <-> stored config
// ---------------------------------------------------------------------------

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Turns "9", "930", "9.30" or "9:30" into "09:30". Leaves anything else as typed.
function normalizeTime(raw) {
  const m = String(raw || "").trim().match(/^(\d{1,2})(?:[:.h]?(\d{2}))?$/);
  if (!m) return String(raw || "").trim();
  const h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (h > 23 || min > 59) return String(raw).trim();
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const DEFAULT_RELATIVE_TIERS = [
  { value: "50", afterHours: "0" },
  { value: "30", afterHours: "48" },
  { value: "10", afterHours: "96" },
];

function fromConfig(raw) {
  const cfg = raw && typeof raw === "object" ? raw : {};
  const mode = cfg.mode === "relative" ? "relative" : "fixed";
  const tiers = Array.isArray(cfg.tiers)
    ? cfg.tiers.map((t) => ({
        value: String(t.value ?? t.percentage ?? ""),
        date: (t.startsAt || "").slice(0, 10),
        time: (t.startsAt || "").slice(11, 16) || "09:00",
        afterHours: t.afterHours === undefined ? "" : String(t.afterHours),
      }))
    : [];
  return {
    mode,
    valueType: cfg.valueType === "amount" ? "amount" : "percentage",
    tiers: tiers.length ? tiers : [{ value: "", date: "", time: "09:00", afterHours: "0" }],
    codePrefix: cfg.codePrefix ?? "",
    endsAfterHours: cfg.endsAfterHours === undefined ? "144" : String(cfg.endsAfterHours),
    appliesTo: ["all", "collections", "products"].includes(cfg.appliesTo) ? cfg.appliesTo : "all",
    productIds: cfg.productIds || [],
    collectionIds: cfg.collectionIds || [],
    minimumType: cfg.minimum?.type || "none",
    minimumValue: cfg.minimum?.value ? String(cfg.minimum.value) : "",
  };
}

const num = (s) => (s === "" || s === null || s === undefined ? NaN : Number(s));

function toConfig(f) {
  return {
    version: CONFIG_VERSION,
    mode: f.mode,
    valueType: f.valueType,
    tiers: f.tiers.map((t) =>
      f.mode === "fixed"
        ? { value: num(t.value), startsAt: t.date && TIME_RE.test(t.time) ? `${t.date}T${t.time}:00` : "" }
        : { value: num(t.value), afterHours: num(t.afterHours) },
    ),
    ...(f.mode === "relative"
      ? { codePrefix: f.codePrefix.trim().toUpperCase(), endsAfterHours: num(f.endsAfterHours) }
      : {}),
    appliesTo: f.appliesTo,
    productIds: f.appliesTo === "products" ? f.productIds : [],
    collectionIds: f.appliesTo === "collections" ? f.collectionIds : [],
    minimum: { type: f.minimumType, value: f.minimumType === "none" ? 0 : num(f.minimumValue) },
  };
}

const MESSAGES = {
  noTiers: "Add at least one step.",
  tooManyTiers: "Too many steps.",
  invalidValue: "Every step needs a value above 0 (and at most 100%).",
  invalidStart: "Every step needs a date and a time like 09:00 (24-hour).",
  invalidAfterHours: "Every step needs a whole number of hours (0 or more).",
  oddHours: "Use an even number of hours (0, 2, 4, 6 …). Codes change value in 2-hour steps.",
  oddEndsAfter: "\"Code valid for\" must be an even number of hours (2-hour steps), or 0 for no expiry.",
  duplicateStart: "Two steps start at the same moment.",
  invalidPrefix: "The code prefix can only use A–Z, 0–9 and -, up to 10 characters.",
  invalidEndsAfter: "\"Code valid for\" must be a whole number of hours (0 = no expiry).",
  noCollections: "Choose at least one collection.",
  tooManyCollections: "Choose at most 100 collections.",
  noProducts: "Choose at least one product.",
  invalidMinimum: "Enter a minimum above 0, or choose \"No minimum\".",
};

const WARNINGS = {
  notDecreasing: "A later step isn't lower than the one before it. Customers who wait would get more.",
  firstTierNotZero: "The first step doesn't start at 0 hours, so a new code gives no discount at first.",
  tierAfterExpiry: "A step starts after the code has expired, so it will never apply.",
};

function formatDate(date, time) {
  if (!date) return "";
  const d = new Date(`${date}T${time || "00:00"}:00`);
  const opts = { weekday: "short", day: "numeric", month: "short" };
  // Use the admin's language, not the browser's.
  const text = shopify?.i18n?.formatDate ? shopify.i18n.formatDate(d, opts) : d.toLocaleDateString(undefined, opts);
  return `${text} ${time}`;
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

function App() {
  const { applyMetafieldChange, data, query, resourcePicker, discounts } = shopify;

  const stored = useMemo(() => {
    const mf = data?.metafields?.find((m) => m.key === "decay-config");
    try {
      return JSON.parse(mf?.value || "null");
    } catch {
      return null;
    }
  }, [data?.metafields]);

  const [form, setForm] = useState(() => {
    const f = fromConfig(stored);
    if (!stored) f.tiers = [{ value: "30", date: "", time: "09:00", afterHours: "0" }];
    return f;
  });
  // Last saved settings. Shopify shows its save bar when the hidden field
  // below differs from this baseline.
  const [saved, setSaved] = useState(form);
  const [showErrors, setShowErrors] = useState(false);
  const [currency, setCurrency] = useState("");
  const [names, setNames] = useState({}); // gid -> title

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setTier = (i, patch) => setForm((f) => ({ ...f, tiers: f.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));

  // Decay only makes product discounts.
  useEffect(() => {
    const classes = discounts?.discountClasses?.value ?? [];
    if (classes.length !== 1 || classes[0] !== "product") discounts?.updateDiscountClasses?.(["product"]);
  }, []);

  // Shop currency and titles of already-selected products/collections.
  useEffect(() => {
    (async () => {
      const ids = [...(form.productIds || []), ...(form.collectionIds || [])];
      const res = await query(
        `query Names($ids: [ID!]!) {
          shop { currencyCode }
          nodes(ids: $ids) { id ... on Product { title } ... on Collection { title } }
        }`,
        { variables: { ids } },
      );
      setCurrency(res?.data?.shop?.currencyCode || "");
      const map = {};
      for (const n of res?.data?.nodes || []) if (n?.id) map[n.id] = n.title;
      setNames(map);
    })();
  }, []);

  const config = toConfig(form);
  const errors = [...validateConfig(config), ...blockErrors(config)];
  const warnings = errors.length ? [] : configWarnings(config);
  const maxTiers = form.mode === "fixed" ? MAX_FIXED_TIERS : MAX_RELATIVE_TIERS;
  const unit = form.valueType === "percentage" ? "%" : currency;

  async function save() {
    if (errors.length) {
      setShowErrors(true);
      throw new Error("Decay settings are incomplete");
    }
    await applyMetafieldChange({
      type: "updateMetafield",
      namespace: "$app",
      key: "decay-config",
      value: JSON.stringify(config),
      valueType: "json",
    });
    await applyMetafieldChange({
      type: "updateMetafield",
      namespace: "$app",
      key: "decay-input",
      value: JSON.stringify(buildInputVariables(config)),
      valueType: "json",
    });
    setSaved(form);
  }

  function changeMode(mode) {
    if (mode === form.mode) return;
    const empty = form.tiers.every((t) => !t.value);
    set({
      mode,
      tiers:
        mode === "relative" && (empty || form.tiers.every((t) => !t.afterHours || t.afterHours === "0"))
          ? DEFAULT_RELATIVE_TIERS.map((t) => ({ ...t, date: "", time: "09:00" }))
          : form.tiers.slice(0, mode === "fixed" ? MAX_FIXED_TIERS : MAX_RELATIVE_TIERS),
    });
  }

  async function pick(type) {
    const key = type === "product" ? "productIds" : "collectionIds";
    const selection = await resourcePicker({
      type,
      multiple: true,
      action: "select",
      selectionIds: form[key].map((id) => ({ id })),
    });
    if (!selection) return;
    setNames((n) => ({ ...n, ...Object.fromEntries(selection.map((s) => [s.id, s.title])) }));
    set({ [key]: selection.map((s) => s.id) });
  }

  const preview = sortedTiers(config)
    .filter((t) => t.value > 0 && (form.mode === "relative" ? Number.isInteger(t.afterHours) : t.startsAt))
    .map((t) =>
      form.mode === "fixed"
        ? `${formatDate(t.startsAt?.slice(0, 10), t.startsAt?.slice(11, 16))} → ${t.value}${unit === "%" ? "%" : ` ${unit}`}`
        : `${t.afterHours} h → ${t.value}${unit === "%" ? "%" : ` ${unit}`}`,
    );
  if (form.mode === "relative" && config.endsAfterHours > 0) preview.push(`${config.endsAfterHours} h → code expires`);

  return (
    <s-function-settings
      onSubmit={(event) => event.waitUntil?.(save())}
      onReset={() => {
        setForm(saved);
        setShowErrors(false);
      }}
    >
      <s-heading>Decay</s-heading>

      {/* Lets Shopify see any change (tiers, pickers, choices) and show the save bar. */}
      <s-box display="none">
        <s-text-field label="" name="decaySettings" value={JSON.stringify(form)} defaultValue={JSON.stringify(saved)} />
      </s-box>

      {showErrors && errors.length ? (
        <s-banner tone="critical" heading="Fix these before saving">
          <s-unordered-list>
            {[...new Set(errors.map((e) => MESSAGES[e.code] || e.code))].map((m) => (
              <s-list-item key={m}>{m}</s-list-item>
            ))}
          </s-unordered-list>
        </s-banner>
      ) : null}
      {warnings.map((w) => (
        <s-banner key={w.code} tone="warning">
          {WARNINGS[w.code]}
        </s-banner>
      ))}

      <s-section>
        <s-stack gap="base">
          <s-choice-list
            label="How the value drops"
            values={[form.mode]}
            onChange={(e) => changeMode(e.currentTarget.values?.[0] || form.mode)}
          >
            <s-choice value="relative" selected={form.mode === "relative"}>
              Per-customer countdown
              <s-text slot="details">Every signup gets a unique code. Its value drops from the moment it's issued.</s-text>
            </s-choice>
            <s-choice value="fixed" selected={form.mode === "fixed"}>
              Fixed schedule
              <s-text slot="details">One shared code whose value changes at dates and times you pick.</s-text>
            </s-choice>
          </s-choice-list>
          <s-choice-list
            label="Discount type"
            values={[form.valueType]}
            onChange={(e) => set({ valueType: e.currentTarget.values?.[0] || form.valueType })}
          >
            <s-choice value="percentage" selected={form.valueType === "percentage"}>Percentage off</s-choice>
            <s-choice value="amount" selected={form.valueType === "amount"}>
              Fixed amount off{currency ? ` (${currency})` : ""}
            </s-choice>
          </s-choice-list>
        </s-stack>
      </s-section>

      <s-section heading="Steps">
        <s-stack gap="base">
          {form.mode === "relative" ? (
            <s-text color="subdued">
              Hours are counted from the moment the customer's code was issued, in 2-hour steps (0, 2, 4 … 48, 96).
              Odd numbers are rounded up.
            </s-text>
          ) : (
            <s-text color="subdued">Times use your store's time zone. Up to {MAX_FIXED_TIERS} steps.</s-text>
          )}
          {form.tiers.map((t, i) => (
            <s-grid
              key={i}
              gridTemplateColumns={form.mode === "fixed" ? "120px 1fr 120px 44px" : "120px 160px 44px"}
              gap="base"
              alignItems="end"
            >
              <s-number-field
                  label={i === 0 ? "Value" : ""}
                  labelAccessibilityVisibility={i === 0 ? "visible" : "exclusive"}
                  name={`tier-${i}-value`}
                  defaultValue={saved.tiers[i]?.value ?? ""}
                  value={t.value}
                  min={0}
                  max={form.valueType === "percentage" ? 100 : undefined}
                  suffix={unit}
                  onInput={(e) => setTier(i, { value: e.currentTarget.value })}
                />
              {form.mode === "fixed" ? (
                <>
                  <s-date-field
                    label={i === 0 ? "From date" : ""}
                    labelAccessibilityVisibility={i === 0 ? "visible" : "exclusive"}
                    name={`tier-${i}-date`}
                    defaultValue={saved.tiers[i]?.date ?? ""}
                    value={t.date}
                    onChange={(e) => setTier(i, { date: e.currentTarget.value })}
                  />
                  <s-text-field
                    label={i === 0 ? "Time" : ""}
                    labelAccessibilityVisibility={i === 0 ? "visible" : "exclusive"}
                    name={`tier-${i}-time`}
                    defaultValue={saved.tiers[i]?.time ?? ""}
                    value={t.time}
                    placeholder="09:00"
                    maxLength={5}
                    onInput={(e) => setTier(i, { time: e.currentTarget.value })}
                    onChange={(e) => setTier(i, { time: normalizeTime(e.currentTarget.value) })}
                  />
                </>
              ) : (
                  <s-number-field
                    label={i === 0 ? "From hour" : ""}
                    labelAccessibilityVisibility={i === 0 ? "visible" : "exclusive"}
                    name={`tier-${i}-hours`}
                    defaultValue={saved.tiers[i]?.afterHours ?? ""}
                    value={t.afterHours}
                    min={0}
                    step={2}
                    suffix="h"
                    onInput={(e) => setTier(i, { afterHours: e.currentTarget.value })}
                    onBlur={(e) => {
                      const v = e.currentTarget.value;
                      if (v !== "" && v != null) setTier(i, { afterHours: String(roundUpToBlock(v)) });
                    }}
                  />
              )}
              {form.tiers.length > 1 ? (
                <s-button
                  variant="tertiary"
                  accessibilityLabel="Remove step"
                  onClick={() => set({ tiers: form.tiers.filter((_, j) => j !== i) })}
                >
                  <s-icon type="x-circle" />
                </s-button>
              ) : (
                <s-box />
              )}
            </s-grid>
          ))}
          {form.tiers.length < maxTiers ? (
            <s-button
              onClick={() =>
                set({ tiers: [...form.tiers, { value: "", date: "", time: "09:00", afterHours: "" }] })
              }
            >
              Add step
            </s-button>
          ) : null}
        </s-stack>
      </s-section>

      {form.mode === "relative" ? (
        <s-section heading="Codes">
          <s-stack gap="base">
            <s-text-field
              label="Code prefix"
              details="Codes look like WELCOME-0J3G2X7QPM. A–Z, 0–9 and -, up to 10 characters."
              name="codePrefix"
              defaultValue={saved.codePrefix}
              value={form.codePrefix}
              maxLength={10}
              onInput={(e) => set({ codePrefix: e.currentTarget.value.toUpperCase() })}
            />
            <s-number-field
              label="Code valid for"
              details="Hours after the code is issued, in 2-hour steps. 0 = no expiry (the discount's end date still applies)."
              name="endsAfterHours"
              defaultValue={saved.endsAfterHours}
              value={form.endsAfterHours}
              min={0}
              step={2}
              suffix="h"
              onInput={(e) => set({ endsAfterHours: e.currentTarget.value })}
              onBlur={(e) => {
                const v = e.currentTarget.value;
                if (v !== "" && v != null) set({ endsAfterHours: String(roundUpToBlock(v)) });
              }}
            />
            <s-text color="subdued">
              Tip: under Maximum discount uses, turn on "Limit to one use per customer". All codes of this discount
              share one usage counter.
            </s-text>
          </s-stack>
        </s-section>
      ) : null}

      <s-section heading="Applies to">
        <s-stack gap="base">
          <s-choice-list
            label="Products"
            name="appliesTo"
            onChange={(e) => set({ appliesTo: e.currentTarget.values?.[0] || form.appliesTo })}
          >
            <s-choice value="all" selected={form.appliesTo === "all"}>All products</s-choice>
            <s-choice value="collections" selected={form.appliesTo === "collections"}>Specific collections</s-choice>
            <s-choice value="products" selected={form.appliesTo === "products"}>Specific products</s-choice>
          </s-choice-list>
          {form.appliesTo !== "all" ? (
            <s-stack gap="small-200">
              <s-button onClick={() => pick(form.appliesTo === "products" ? "product" : "collection")}>
                {form.appliesTo === "products" ? "Choose products" : "Choose collections"}
              </s-button>
              {(form.appliesTo === "products" ? form.productIds : form.collectionIds).map((id) => (
                <s-text key={id}>• {names[id] || id.split("/").pop()}</s-text>
              ))}
            </s-stack>
          ) : null}
          <s-choice-list
            label="Minimum purchase"
            name="minimumType"
            onChange={(e) => set({ minimumType: e.currentTarget.values?.[0] || form.minimumType })}
          >
            <s-choice value="none" selected={form.minimumType === "none"}>No minimum</s-choice>
            <s-choice value="subtotal" selected={form.minimumType === "subtotal"}>
              Minimum amount{currency ? ` (${currency})` : ""}
            </s-choice>
            <s-choice value="quantity" selected={form.minimumType === "quantity"}>Minimum number of items</s-choice>
          </s-choice-list>
          {form.minimumType !== "none" ? (
            <s-number-field
              label={form.minimumType === "subtotal" ? "Minimum amount" : "Minimum items"}
              details="Counted over the products this discount applies to."
              name="minimumValue"
              defaultValue={saved.minimumValue}
              value={form.minimumValue}
              min={0}
              onInput={(e) => set({ minimumValue: e.currentTarget.value })}
            />
          ) : null}
        </s-stack>
      </s-section>

      {preview.length ? (
        <s-section heading="Preview">
          <s-stack gap="small-200">
            {preview.map((line) => (
              <s-text key={line}>{line}</s-text>
            ))}
            {form.mode === "fixed" ? (
              <s-text color="subdued">Before the first step the code gives no discount. Match the start date above.</s-text>
            ) : null}
          </s-stack>
        </s-section>
      ) : null}
    </s-function-settings>
  );
}
