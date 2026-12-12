import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useEffect, useRef } from "react";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { listDecayDiscountsWithError, newDecayDiscountUrl } from "../lib/admin.server";
import { numericId } from "../lib/format";
import { codesIssuedSince, getShopSettings, listMappings, recordReviewPrompt, shouldAskForReview } from "../lib/shops.server";
import { publisher } from "../lib/publisher.server";
import { clearPlanCache, freeCodesPerMonth, getPlan, planSelectionUrl, startOfMonthUTC } from "../lib/billing.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const gql = (query: string, opts?: any) => admin.graphql(query, opts);
  const shop = session.shop;
  // Always show the current plan here, e.g. right after a plan change.
  clearPlanCache(shop);
  const [settings, list, mappings, plan, usedThisMonth, createUrl] = await Promise.all([
    getShopSettings(shop),
    listDecayDiscountsWithError(gql, shop),
    listMappings(shop),
    getPlan(gql, shop),
    codesIssuedSince(shop, startOfMonthUTC(new Date())),
    newDecayDiscountUrl(gql),
  ]);
  return {
    shop,
    settings,
    discounts: list.items,
    mappings,
    listError: list.error,
    createUrl,
    plan: { paid: plan.paid, name: plan.name, url: planSelectionUrl(shop, plan.handle), used: usedThisMonth, limit: freeCodesPerMonth() },
    askReview: shouldAskForReview(settings, list.items.reduce((n, d) => n + d.timesUsed, 0)),
    embedSeen: Boolean(settings.embedSeenAt && Date.now() - new Date(settings.embedSeenAt).getTime() < 7 * 86400_000),
    support: supportLinks(shop),
    embedUrl: `https://${shop}/admin/themes/current/editor?context=apps&activateAppId=${process.env.SHOPIFY_API_KEY}/decay-embed`,
  };
};

// Pre-filled support email, so Thomas sees straight away which store writes.
function supportLinks(shop: string) {
  const subject = `Decay support – ${shop}`;
  const body = `Store: ${shop}\n\nWhat are you trying to do, and what happens instead?\n\n`;
  return {
    email: `mailto:${publisher().email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
    call: "https://calendar.app.google/i9gbVdPbeQDZYhKw5",
  };
}

// Remembers what Shopify answered to the review request.
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  if (form.get("intent") === "review-result") await recordReviewPrompt(session.shop, String(form.get("code") ?? ""));
  return { ok: true };
};

/**
 * Asks for an App Store review once a Decay code has actually been used at
 * checkout: after the app has proven itself, never on first open, and with
 * neutral wording (Shopify shows its own standard review modal).
 */
function ReviewRequest({ ask }: { ask: boolean }) {
  const shopify = useAppBridge();
  const fetcher = useFetcher();
  const asked = useRef(false);
  useEffect(() => {
    if (!ask || asked.current) return;
    asked.current = true;
    const t = setTimeout(async () => {
      try {
        const result: any = await (shopify as any).reviews.request();
        fetcher.submit({ intent: "review-result", code: result?.code ?? (result?.success ? "success" : "unknown") }, { method: "post" });
      } catch (err) {
        console.error("[decay] review request failed", err);
      }
    }, 4000);
    return () => clearTimeout(t);
  }, [ask]);
  return null;
}

function Step({ done, title, children }: { done: boolean; title: string; children: React.ReactNode }) {
  return (
    <s-grid gridTemplateColumns="auto 1fr" gap="base" alignItems="start">
      <s-icon type={done ? "check-circle-filled" : "circle"} tone={done ? "success" : "neutral"} />
      <s-stack gap="small-200">
        <s-text type="strong">{title}</s-text>
        {children}
      </s-stack>
    </s-grid>
  );
}

export default function Index() {
  const { settings, discounts, mappings, plan, embedUrl, listError, createUrl, embedSeen, askReview, support } = useLoaderData<typeof loader>();
  const hasDiscount = discounts.length > 0;
  const usesRelative = discounts.some((d) => d.mode === "relative");

  return (
    <s-page heading="Decay">
      <ReviewRequest ask={askReview} />
      <s-button slot="primary-action" href={createUrl} target="_top">
        Create Decay discount
      </s-button>

      {!plan.paid && plan.used >= plan.limit ? (
        <s-banner tone="critical" heading="Free limit reached">
          {plan.limit} new per-customer codes have been issued this month, so new signups don't get a code until next
          month. Codes already issued keep working.{" "}
          <s-link href={plan.url} target="_top">Upgrade for unlimited codes</s-link>
        </s-banner>
      ) : !plan.paid && plan.used >= plan.limit * 0.8 ? (
        <s-banner tone="warning" heading="Almost at the free limit">
          {plan.used} of {plan.limit} free per-customer codes used this month.{" "}
          <s-link href={plan.url} target="_top">See plans</s-link>
        </s-banner>
      ) : null}

      <s-section heading="Get started">
        <s-stack gap="base">
          <Step done={hasDiscount} title="1. Create a Decay discount">
            <s-paragraph>
              <s-link href={createUrl} target="_top">Create a Decay discount</s-link>, or go to Discounts → Create
              discount → <s-text type="strong">Decay – time-based discount</s-text>. Set the code, dates and limits as
              usual, then set the steps in the Decay block.
            </s-paragraph>
          </Step>
          <Step done={!usesRelative || settings.klaviyoConnected} title="2. Connect Klaviyo (per-customer codes only)">
            <s-paragraph>
              Needed to email each customer their code. <s-link href="/app/settings">Open settings</s-link>
            </s-paragraph>
          </Step>
          <Step done={!usesRelative || mappings.length > 0} title="3. Link a signup form to the discount">
            <s-paragraph>
              Tell Decay which form issues codes. <s-link href="/app/forms">Signup forms</s-link>
            </s-paragraph>
          </Step>
          <Step done={embedSeen} title="4. Turn on the Decay app embed in your theme">
            <s-paragraph>
              The embed shows the customer's code in your signup form's success message and works on every page of
              any theme. <s-link href={embedUrl} target="_blank">Open the theme editor with Decay switched on</s-link>,
              then click <s-text type="strong">Save</s-text> in the top right.
            </s-paragraph>
            <s-paragraph>
              {embedSeen
                ? "Decay is active on your storefront."
                : "This step ticks itself once a visitor (or you) opens your storefront with the embed on."}{" "}
              <s-link href="/app/help#embed">Step-by-step guide with screenshots</s-link>
            </s-paragraph>
          </Step>
        </s-stack>
      </s-section>

      <s-section heading="Your Decay discounts">
        {listError ? (
          <s-banner tone="critical" heading="Couldn't load your Decay discounts">{listError}</s-banner>
        ) : discounts.length === 0 ? (
          <s-paragraph>No Decay discounts yet.</s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header>Discount</s-table-header>
              <s-table-header>Type</s-table-header>
              <s-table-header>Status</s-table-header>
              <s-table-header format="numeric">Codes issued</s-table-header>
              <s-table-header format="numeric">Used</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {discounts.map((d) => (
                <s-table-row key={d.id}>
                  <s-table-cell>
                    <s-link href={`shopify://admin/discounts/${numericId(d.id)}`} target="_top">
                      {d.title}
                    </s-link>
                  </s-table-cell>
                  <s-table-cell>{d.mode === "relative" ? "Per-customer countdown" : d.mode === "fixed" ? "Fixed schedule" : "Not set up"}</s-table-cell>
                  <s-table-cell>
                    <s-badge tone={d.status === "ACTIVE" ? "success" : "neutral"}>{d.status.toLowerCase()}</s-badge>
                  </s-table-cell>
                  <s-table-cell>{d.mode === "relative" ? d.codesIssued : "–"}</s-table-cell>
                  <s-table-cell>{d.timesUsed}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>

      <s-section slot="aside" heading="Plan">
        <s-stack gap="small-200">
          <s-paragraph>{plan.paid ? `${plan.name} plan: unlimited codes.` : "Free plan."}</s-paragraph>
          <s-paragraph>
            {plan.paid
              ? `${plan.used} per-customer codes issued this month.`
              : `${plan.used} of ${plan.limit} free per-customer codes used this month. Fixed schedules are always unlimited.`}
          </s-paragraph>
          <s-link href={plan.url} target="_top">{plan.paid ? "Change plan" : "Upgrade"}</s-link>
        </s-stack>
      </s-section>

      <s-section slot="aside" heading="Need help?">
        <s-stack gap="small-200">
          <s-paragraph>Questions, or stuck setting something up? Email me and I'll reply within 24 hours.</s-paragraph>
          <s-stack direction="inline" gap="small-200">
            <s-button variant="primary" href={support.email} target="_blank">Email support</s-button>
            <s-button href={support.call} target="_blank">Book a 15-min call</s-button>
          </s-stack>
          <s-paragraph>
            Or read the step-by-step guide in <s-link href="/app/help">How it works</s-link>.
          </s-paragraph>
        </s-stack>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
