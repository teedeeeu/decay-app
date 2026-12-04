import { useEffect } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { getShopSettings, markKlaviyoTested, saveKlaviyoKey, saveShopOptions } from "../lib/shops.server";
import { KLAVIYO_METRIC, sendKlaviyoEvent } from "../lib/klaviyo.server";
import { decrypt } from "../lib/crypto.server";
import { q } from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  return { settings: await getShopSettings(session.shop), metric: KLAVIYO_METRIC };
};

type ActionData = { ok: boolean; message: string };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionData> => {
  const { admin, session } = await authenticate.admin(request);
  const shop = session.shop;
  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "connect") {
    const key = String(form.get("apiKey") || "").trim();
    if (!/^pk_[A-Za-z0-9_-]{20,200}$/.test(key)) {
      return { ok: false, message: "That doesn't look like a Klaviyo private API key (it starts with pk_)." };
    }
    await saveKlaviyoKey(shop, key);
    return sendTestEvent(admin, shop, key);
  }
  if (intent === "test") {
    const row = await q("SELECT klaviyo_key_enc FROM decay_shop WHERE shop = $1", [shop]);
    const enc = row.rows[0]?.klaviyo_key_enc;
    if (!enc) return { ok: false, message: "Connect Klaviyo first." };
    return sendTestEvent(admin, shop, decrypt(enc));
  }
  if (intent === "disconnect") {
    await saveKlaviyoKey(shop, null);
    return { ok: true, message: "Klaviyo disconnected." };
  }
  if (intent === "options") {
    const cap = Number(form.get("dailyCodeCap"));
    if (!Number.isFinite(cap) || cap < 1) return { ok: false, message: "The daily limit must be at least 1." };
    await saveShopOptions(shop, { revealOnScreen: form.get("revealOnScreen") === "on", dailyCodeCap: cap });
    return { ok: true, message: "Settings saved." };
  }
  return { ok: false, message: "Unknown action." };
};

async function sendTestEvent(admin: any, shop: string, key: string): Promise<ActionData> {
  const res = await admin.graphql(`#graphql
    query { shop { email currencyCode } }`);
  const { data } = await res.json();
  const result = await sendKlaviyoEvent(key, data.shop.email, {
    code: "TEST-0000000000",
    discount_title: "Decay test event",
    value_type: "percentage",
    currency: data.shop.currencyCode,
    valid_hours: 144,
    tiers: [{ value: 50, after_hours: 0 }],
    first_value: 50,
    test: true,
  });
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.status === 401 || result.status === 403
          ? "Klaviyo refused the key. Check that it's a private key with the Events (write) scope."
          : `Klaviyo returned an error: ${result.message}`,
    };
  }
  await markKlaviyoTested(shop);
  return { ok: true, message: `Test event sent to ${data.shop.email}. The metric "${KLAVIYO_METRIC}" is now in Klaviyo.` };
}

export default function Settings() {
  const { settings, metric } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();
  const busy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data) shopify.toast.show(fetcher.data.message, { isError: !fetcher.data.ok });
  }, [fetcher.data, shopify]);

  return (
    <s-page heading="Settings">
      <s-section heading="Klaviyo">
        {settings.klaviyoConnected ? (
          <s-stack gap="base">
            <s-banner tone="success">
              Klaviyo is connected.
              {settings.klaviyoTestedAt ? " A test event was received." : " Send a test event to finish setup."}
            </s-banner>
            <s-paragraph>
              In Klaviyo, create a flow with the trigger <s-text type="strong">{metric}</s-text> and put{" "}
              <s-text type="strong">{"{{ event.code }}"}</s-text> in the email where the code should appear.
            </s-paragraph>
            <s-stack direction="inline" gap="base">
              <s-button
                onClick={() => fetcher.submit({ intent: "test" }, { method: "post" })}
                {...(busy ? { loading: true } : {})}
              >
                Send test event
              </s-button>
              <s-button
                tone="critical"
                variant="tertiary"
                onClick={() => fetcher.submit({ intent: "disconnect" }, { method: "post" })}
              >
                Disconnect
              </s-button>
            </s-stack>
          </s-stack>
        ) : (
          <fetcher.Form method="post">
            <s-stack gap="base">
              <s-paragraph>
                In Klaviyo, go to Settings → API keys → Create private API key. Give it the{" "}
                <s-text type="strong">Events: Full access</s-text> scope and paste it here. It's stored encrypted.
              </s-paragraph>
              <s-password-field name="apiKey" label="Klaviyo private API key" autocomplete="off" />
              <input type="hidden" name="intent" value="connect" />
              <s-button type="submit" variant="primary" {...(busy ? { loading: true } : {})}>
                Connect and send test event
              </s-button>
            </s-stack>
          </fetcher.Form>
        )}
      </s-section>

      <s-section heading="Per-customer codes">
        <fetcher.Form method="post">
          <s-stack gap="base">
            <s-checkbox
              name="revealOnScreen"
              label="Show the code in the signup form's success message"
              details="Turn off to send codes by email only. That makes it harder to collect codes with fake email addresses."
              defaultChecked={settings.revealOnScreen}
            />
            <s-number-field
              name="dailyCodeCap"
              label="Maximum new codes per day"
              details="A safety limit against abuse. Raise it before a big campaign."
              min={1}
              defaultValue={String(settings.dailyCodeCap)}
            />
            <input type="hidden" name="intent" value="options" />
            <s-button type="submit">Save</s-button>
          </s-stack>
        </fetcher.Form>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
