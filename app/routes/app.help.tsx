import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { publisher } from "../lib/publisher.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return { supportEmail: publisher().email };
};

export default function Help() {
  const { supportEmail } = useLoaderData<typeof loader>();
  return (
    <s-page heading="How Decay works">
      <s-section heading="Two kinds of decaying discount">
        <s-paragraph>
          <s-text type="strong">Fixed schedule.</s-text> One shared code (for example EARLYBIRD) whose value changes at
          dates and times you pick: 30% on Friday, 20% on Saturday, 10% on Sunday. Up to 6 steps.
        </s-paragraph>
        <s-paragraph>
          <s-text type="strong">Per-customer countdown.</s-text> Every signup gets their own code. Its value drops from
          the moment it was issued: 50% for 2 days, then 30%, then 10%, then it expires.
        </s-paragraph>
      </s-section>
      <s-section heading="Good to know">
        <s-unordered-list>
          <s-list-item>
            The value is worked out at checkout using your store's time zone. Nothing runs on a timer, so changes
            are never missed or late.
          </s-list-item>
          <s-list-item>
            Per-customer steps switch in 2-hour blocks, always in the customer's favour: a "from 48 hours" step
            starts 50 to 51 hours after the code was issued, never earlier. Expiry works the same way.
          </s-list-item>
          <s-list-item>
            The cart is recalculated whenever it changes. A customer who waits past a step sees the new value at
            checkout.
          </s-list-item>
          <s-list-item>
            Before the first step of a fixed schedule, the code gives no discount. Set the discount's start date to
            the first step.
          </s-list-item>
          <s-list-item>
            All per-customer codes of a discount share one usage counter. Use "Limit to one use per customer" in the
            discount's settings.
          </s-list-item>
          <s-list-item>
            Changing your store's time zone shifts the countdown of codes that were already issued.
          </s-list-item>
          <s-list-item>A store can have up to 25 active discounts that use apps like Decay.</s-list-item>
          <s-list-item>
            The free plan includes 50 new per-customer codes a month. Fixed schedules are always unlimited.
          </s-list-item>
        </s-unordered-list>
      </s-section>
      <s-section heading="Need help?">
        <s-paragraph>
          See the <s-link href="/support" target="_blank">support page</s-link> or email {supportEmail}.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
