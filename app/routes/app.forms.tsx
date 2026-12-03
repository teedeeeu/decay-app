import { useEffect } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { listDecayDiscounts } from "../lib/admin.server";
import { addMapping, listMappings, removeMapping } from "../lib/shops.server";

const PROVIDERS = [
  { value: "klaviyo", label: "Klaviyo form" },
  { value: "shopify", label: "Your theme's newsletter form (Shopify)" },
  { value: "custom", label: "Other form (developer setup)" },
];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const discounts = (await listDecayDiscounts((query, opts) => admin.graphql(query, opts), session.shop)).filter(
    (d) => d.mode === "relative",
  );
  return { discounts, mappings: await listMappings(session.shop) };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  if (form.get("intent") === "remove") {
    await removeMapping(session.shop, String(form.get("id")));
    return { ok: true, message: "Form unlinked." };
  }
  const provider = String(form.get("provider") || "");
  // The theme's newsletter form has no ID to enter.
  const formId = provider === "shopify" ? "newsletter" : String(form.get("formId") || "").trim();
  const discountId = String(form.get("discountId") || "");
  if (!PROVIDERS.some((p) => p.value === provider)) return { ok: false, message: "Choose a form type." };
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(formId)) return { ok: false, message: "Enter the form ID (letters and numbers only)." };
  if (!discountId.startsWith("gid://shopify/DiscountCodeNode/")) return { ok: false, message: "Choose a discount." };
  await addMapping(session.shop, provider, formId, discountId);
  return { ok: true, message: "Form linked." };
};

export default function Forms() {
  const { discounts, mappings } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();
  useEffect(() => {
    if (fetcher.data) shopify.toast.show(fetcher.data.message, { isError: !fetcher.data.ok });
  }, [fetcher.data, shopify]);
  const title = (id: string) => discounts.find((d) => d.id === id)?.title ?? "Deleted or not per-customer";

  return (
    <s-page heading="Signup forms">
      <s-section heading="Link a form">
        {discounts.length === 0 ? (
          <s-banner tone="info">
            First create a Decay discount with <s-text type="strong">Per-customer countdown</s-text> as its type.
          </s-banner>
        ) : (
          <fetcher.Form method="post">
            <s-stack gap="base">
              <s-choice-list name="provider" label="Form type">
                {PROVIDERS.map((p, i) => (
                  <s-choice key={p.value} value={p.value} defaultSelected={i === 0}>
                    {p.label}
                  </s-choice>
                ))}
              </s-choice-list>
              <s-text-field
                name="formId"
                label="Form ID (Klaviyo and other forms)"
                details="In Klaviyo: Sign-up forms → open the form; the ID is the last part of the URL (e.g. XyZ12a). Leave empty for your theme's newsletter form."
              />
              <s-choice-list name="discountId" label="Discount that issues the codes">
                {discounts.map((d, i) => (
                  <s-choice key={d.id} value={d.id} defaultSelected={i === 0}>
                    {d.title}
                  </s-choice>
                ))}
              </s-choice-list>
              <s-paragraph>
                Klaviyo and other forms: in the form's success step, write{" "}
                <s-text type="strong">{"{DECAY_CODE}"}</s-text> where the code should appear. Your theme's newsletter
                form: Decay shows the code in a small card after the customer subscribes.
              </s-paragraph>
              <s-button type="submit" variant="primary">Link form</s-button>
            </s-stack>
          </fetcher.Form>
        )}
      </s-section>

      <s-section heading="Linked forms">
        {mappings.length === 0 ? (
          <s-paragraph>No forms linked yet.</s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header>Form</s-table-header>
              <s-table-header>Discount</s-table-header>
              <s-table-header></s-table-header>
            </s-table-header-row>
            <s-table-body>
              {mappings.map((m) => (
                <s-table-row key={m.id}>
                  <s-table-cell>
                    {PROVIDERS.find((p) => p.value === m.provider)?.label ?? m.provider}
                    {m.provider === "shopify" ? "" : `: ${m.formId}`}
                  </s-table-cell>
                  <s-table-cell>{title(m.discountId)}</s-table-cell>
                  <s-table-cell>
                    <s-button
                      variant="tertiary"
                      tone="critical"
                      onClick={() => fetcher.submit({ intent: "remove", id: m.id }, { method: "post" })}
                    >
                      Unlink
                    </s-button>
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
