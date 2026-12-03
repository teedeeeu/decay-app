# Getting Decay live – step by step

No terminal needed. You'll click through four websites: the Shopify Dev Dashboard,
Render, GitHub and a test store. Claude makes every code change in GitHub.

---

## 1. Create the app in Shopify (5 min)

1. Go to https://dev.shopify.com/dashboard and log in with your Partner account.
2. **Create app** → *Start from Dev Dashboard* → name it **Decay**.
3. Open the app → **Settings**. Keep this tab open: you need the
   **Client ID** and **Client secret** in step 2.

## 2. Put the server online with Render (10 min)

1. Make an account at https://render.com and log in with GitHub.
2. **New → Blueprint** → choose the `decay-app` repository → **Connect**.
3. Render reads `render.yaml` and proposes a web service (`decay-app`) and a
   database (`decay-db`) in Frankfurt. Fill in the two empty fields:
   - `SHOPIFY_API_KEY` = the **Client ID** from step 1
   - `SHOPIFY_API_SECRET` = the **Client secret** from step 1
4. **Apply**. The first build takes about 5 minutes.
5. Copy the service URL shown at the top, e.g. `https://decay-app.onrender.com`.

Cost: about $7/month for the server (Starter) plus about $6/month for the
database. The free plans don't work for this: the free server goes to sleep
and the free database is deleted after 30 days.

## 3. Send Claude two values

Send Claude the **Client ID** and the **Render URL**. Claude puts them in
`shopify.app.toml` and pushes the change. (Don't send the client secret: it
only goes into Render.)

## 4. Let GitHub deploy to Shopify automatically (5 min)

1. Dev Dashboard → your app → **Settings** → **App CLI automation token** → **Manage** →
   **Add service account**. Name it `github`, pick 180 days, choose **App development**
   and the Decay app. Copy the token right away (it's shown only once). It expires, so
   repeat this step and update the GitHub secret when it does.
2. GitHub → `decay-app` → **Settings → Secrets and variables → Actions**:
   - **Secrets** tab → *New repository secret*: name `SHOPIFY_SERVICE_ACCOUNT_TOKEN`, value = the token.
   - **Variables** tab → *New repository variable*: name `SHOPIFY_DEPLOY_ENABLED`, value `true`.
3. GitHub → **Actions** → *Deploy to Shopify* → **Run workflow**.
   When it's green, Shopify has the discount function, the settings block and the theme embed.

From then on, every change Claude pushes deploys itself: Render updates the
server and GitHub updates Shopify.

## 5. Test on a development store (15 min)

1. Dev Dashboard → **Stores** → create a development store (if you don't have one).
2. Dev Dashboard → your app → **Install** on that store.
3. In the store admin: **Discounts → Create discount → Decay – time-based discount**.
   - Fixed schedule: set three steps, save, then try the code in the cart.
   - Per-customer countdown: set the prefix and steps, save.
4. In the app (Apps → Decay):
   - **Settings**: paste a Klaviyo private key (Events: Full access). A test event is sent.
   - **Signup forms**: link your Klaviyo form ID to the per-customer discount.
   - **Home → step 4**: turn on the Decay app embed in the theme.
5. In Klaviyo: the form's success step shows `{DECAY_CODE}`; create a flow
   triggered by the metric **Decay code issued** with `{{ event.code }}` in the email.

## 6. Before submitting to the App Store

1. Render → decay-app → Environment: fill in `PUBLISHER_NAME`,
   `PUBLISHER_ADDRESS` and `SUPPORT_EMAIL` (shown on /privacy and /support).
2. Partner Dashboard → Decay → Pricing: create the plans from
   [LISTING.md](LISTING.md). Keep "Free" in the free plan's name.
3. Listing: copy the texts from [LISTING.md](LISTING.md), take the screenshots,
   export the icon from the logo canvas.
4. Distribution: Partner Dashboard → Apps → Decay → **Distribution** → Public,
   run the App Store checks, then submit.
