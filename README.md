# Decay – time-based discount codes

A public Shopify app: one discount code whose value drops over time.

| Mode | Code | Clock starts | Example |
|---|---|---|---|
| Fixed schedule | One shared code (`EARLYBIRD`) | At set dates | Fri 30% → Sat 20% → Sun 10% |
| Per-customer countdown | Unique code per signup (`FK-0J3G2X7QPM`) | When that code was issued | 0 h 50% → 48 h 30% → 96 h 10% → expires at 144 h |

**Setting it up:** see [docs/SETUP.md](docs/SETUP.md). Listing texts and pricing: [docs/LISTING.md](docs/LISTING.md).

## How it works

```
Shopify Admin → Discounts → Create → "Decay – time-based discount"
  └─ extensions/decay-settings   settings block; writes $app:decay-config + $app:decay-input

Checkout → extensions/decay-discount   Discount Function
  reads the config + Shopify's store clock → picks the step → discounts eligible lines

Per-customer codes:
  signup form submit → extensions/decay-embed (theme app embed)
    → https://<shop>/apps/decay/issue   (App Proxy, signed by Shopify)
    → app server: creates the code (discountRedeemCodeBulkAdd), sends the
      Klaviyo event "Decay code issued", returns the code for the success step
```

The value is decided at checkout from the store clock, so nothing runs on a
timer. The server is only needed to *create* per-customer codes; existing codes
keep working if it's down.

## Repository

| Path | What |
|---|---|
| `extensions/decay-discount` | Discount Function (JS → wasm). `src/decay.js` holds all tier logic, shared with the server and the settings block. |
| `extensions/decay-settings` | Admin settings block (Preact + Polaris web components). |
| `extensions/decay-embed` | Theme app embed: Klaviyo forms + a `window.Decay.issue()` hook for others. |
| `app/lib/storefront.server.ts` | App Proxy endpoints and abuse brakes. |
| `app/lib/codes.server.ts` | Code creation, dedupe (hashed email), Klaviyo event. |
| `app/routes/app.*` | Embedded admin pages: home/onboarding, signup forms, settings, help. |
| `app/routes/webhooks.*` | Uninstall and mandatory privacy webhooks. |
| `render.yaml` | Render Blueprint (server + Postgres). |

## Design decisions (vs. the custom-app v1)

- **Relative mode is DST-safe.** Elapsed hours subtract 2 (rounded-down creation
  hour + one possible daylight-saving hour), so a step never switches or expires
  early. A "from 48 h" step starts 50–51 h after issue.
- **2-hour steps stay.** Hourly needs 23 clock checks; even a relative-only
  function without collections and currency fields fits 21.
- **Abuse brakes on code issuance:** signed page token (minimum 2 s age, 3 uses),
  one code per email per discount, per-email and per-shop burst limits, a daily
  cap per shop, and an optional email-only mode.
- **Privacy:** only a SHA-256 hash of the email is stored; privacy webhooks
  delete rows.
- **Billing:** Shopify App Pricing. Free plan = unlimited fixed schedules +
  `FREE_CODES_PER_MONTH` (50) new per-customer codes a month; any paid plan =
  unlimited. Existing codes always keep working.

## Development

```bash
npm install
DATABASE_URL=postgres://… npm test     # function + server tests (needs Postgres)
npm run typecheck && npm run build
python -I tests/embed_test.py extensions/decay-embed/assets/decay-embed.js   # needs playwright
shopify app dev                        # local dev against a dev store
```

Query cost of the function input is exactly 30 (Shopify's cap); see the
comment in `extensions/decay-discount/src/run.graphql` before adding fields.
