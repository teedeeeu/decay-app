# App Store listing – ready to paste

Partner Dashboard → Apps → Decay → Distribution → App Store listing.

## Basics

| Field | Value |
|---|---|
| App name | Decay – Melting Discount Codes |
| App icon | Export "App icon (1200 × 1200)" from the Decay logo canvas as PNG |
| Privacy policy URL | https://decay-app.onrender.com/privacy |
| Support URL | https://decay-app.onrender.com/support |
| Terms of service | https://decay-app.onrender.com/terms |
| Marketing website | https://decay-app.onrender.com |
| Screencast URL | https://decay-app.onrender.com/screencast.mp4 |
| Category | Marketing and conversion → Discounts |

Fill in `PUBLISHER_NAME`, `PUBLISHER_ADDRESS`, `PUBLISHER_VAT` and `SUPPORT_EMAIL` on Render
first: the privacy and support pages show them.

## Tagline (max 62 characters)

> Discount codes that melt over time: 50% today, 10% next week

## Introduction (max 100 characters)

> Turn signups into first orders sooner with a welcome code whose value drops step by step.

## Details

> Decay replaces the flat welcome code with one that rewards acting fast. Each subscriber gets their own code: 50% for the first two days, then 30%, then 10%, then it expires. Customers get a reason to buy now, and a second and third chance instead of a hard deadline.
>
> Prefer one shared code? Use a fixed schedule: EARLYBIRD gives 30% on Friday, 20% on Saturday and 10% on Sunday.
>
> Decay runs natively inside Shopify: the value is worked out at checkout from your store's clock, so changes are never late or missed, and it works on every Shopify plan.

## Feature list (max 5, 80 characters each)

1. Unique per-subscriber codes whose value drops in steps you choose
2. Fixed-schedule codes that change value at set dates and times
3. Code appears in your Klaviyo signup form and welcome email
4. Set up in Shopify's own Discounts screen; percentages or fixed amounts
5. Native Shopify Function: no scripts, works on all plans and markets

## Pricing (create in Partner Dashboard → Pricing, Shopify App Pricing)

| Plan | Price | Listing text |
|---|---|---|
| Free | 0 | Unlimited fixed schedules · 50 per-customer codes a month |
| Monthly | 2 / month | Unlimited per-customer codes |
| Yearly | 19 / year | Unlimited per-customer codes, about 2 months free |

The app treats any active plan whose name doesn't contain "Free" as paid,
so keep the word "Free" in the free plan's name.

## Screenshots to take (1600 × 900, on the development store)

1. The Decay block in Discounts → Create discount, per-customer mode, with the preview.
2. A Klaviyo signup form's success step showing a real code.
3. The cart with the code applied at the first step.
4. Decay's home page with the getting-started checklist.
5. The fixed-schedule preview (Fri 30% → Sat 20% → Sun 10%).

## Demo store / test instructions for Shopify's reviewers

> 1. Install Decay. Go to Discounts → Create discount → "Decay – time-based discount".
> 2. Choose "Fixed schedule", add a step starting in the past at 20%, save. Use the code in the cart: 20% off.
> 3. For per-customer codes: Decay → Settings (Klaviyo key optional for the test), Decay → Signup forms → link a form, enable the Decay app embed. Or call `window.Decay.issue("<form id>", "test@example.com")` in the storefront console after linking a form as "Other form".

---

# Klaviyo flow – for merchants (also in the Help page)

1. Decay → Settings → connect Klaviyo and send a test event. The metric
   **Decay code issued** now exists in Klaviyo.
2. Klaviyo → Flows → Create flow → Build your own → Trigger: **Metric** →
   **Decay code issued**.
3. Add an email. Put `{{ event.code }}` where the code goes.
   Optional: `{{ event.first_value }}` for the first step's value and
   `{{ event.valid_hours }}` for how long the code lasts.
4. Optional reminder: a time delay of 44 hours, then a second email
   "Your discount drops to 30% in 4 hours: {{ event.code }}". Adjust to your steps.
5. In the signup form's success step, write `{DECAY_CODE}` where the code
   should appear.
