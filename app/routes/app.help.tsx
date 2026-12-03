import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { publisher } from "../lib/publisher.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  return {
    supportEmail: publisher().email,
    embedUrl: `https://${session.shop}/admin/themes/current/editor?context=apps&activateAppId=${process.env.SHOPIFY_API_KEY}/decay-embed`,
    themesUrl: `https://${session.shop}/admin/themes`,
  };
};

export default function Help() {
  const { supportEmail, embedUrl, themesUrl } = useLoaderData<typeof loader>();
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
      <s-section heading="Set up the Decay app embed">
        <div id="embed" />
        <s-paragraph>
          The Decay app embed puts the customer's code on screen after they sign up, and can add it to their cart. It is
          one set of steps for every theme: app embeds work in all Shopify themes, Online Store 2.0 and older
          ("vintage") ones alike. You don't add it to a page or section.
        </s-paragraph>
        <s-stack direction="inline" gap="base">
          <s-button variant="primary" href={embedUrl} target="_blank">Open theme editor with Decay switched on</s-button>
          <s-button href="/screencast.mp4" target="_blank">Watch the 4-minute video</s-button>
        </s-stack>

        <s-heading>Turn it on</s-heading>
        <s-ordered-list>
          <s-list-item>
            Click <s-text type="strong">Open theme editor with Decay switched on</s-text> above. Your live theme opens
            with the Decay switch already on. (Want it on another theme? Go to{" "}
            <s-link href={themesUrl} target="_blank">Online Store → Themes</s-link>, click{" "}
            <s-text type="strong">Customize</s-text> on that theme, then the <s-text type="strong">App embeds</s-text>{" "}
            icon in the left bar.)
          </s-list-item>
          <s-list-item>
            Check that <s-text type="strong">Decay</s-text> is switched on in the App embeds panel, as in the picture
            below.
          </s-list-item>
          <s-list-item>
            Click <s-text type="strong">Save</s-text> in the top right. Nothing is live until you save.
          </s-list-item>
          <s-list-item>
            In the signup form's success message (for example your theme's newsletter section), write{" "}
            <s-text type="strong">{"{DECAY_CODE}"}</s-text> where the code should appear. Decay replaces it with the
            customer's code. Then link that form under <s-link href="/app/forms">Signup forms</s-link>.
          </s-list-item>
        </s-ordered-list>
        <s-image
          src="/help-embed-toggle.png"
          alt="Theme editor, App embeds panel: the Decay embed with its switch turned on."
          inlineSize="auto"
          aspectRatio="700/270"
          objectFit="contain"
          borderRadius="base"
        />

        <s-heading>Where it appears</s-heading>
        <s-paragraph>
          The embed loads on every page template (home, product, collection, cart, pages and so on), so a signup form
          anywhere in your store can show a code. It is invisible until a linked form is submitted: then it fills in{" "}
          <s-text type="strong">{"{DECAY_CODE}"}</s-text> in that form's success message. It doesn't appear at checkout;
          the discount itself is applied there by Shopify.
        </s-paragraph>

        <s-heading>Its settings</s-heading>
        <s-paragraph>Click the arrow next to Decay in the App embeds panel to open them:</s-paragraph>
        <s-unordered-list>
          <s-list-item>
            <s-text type="strong">While the code is being created:</s-text> shown for a moment while the code is made.
          </s-list-item>
          <s-list-item>
            <s-text type="strong">When codes are sent by email only:</s-text> shown instead of the code if you turned
            off "Show the code in the signup form's success message" in Decay's Settings.
          </s-list-item>
          <s-list-item>
            <s-text type="strong">If the code can't be shown:</s-text> shown if something goes wrong, for example the
            free monthly limit is reached.
          </s-list-item>
          <s-list-item>
            <s-text type="strong">Apply the code to the cart automatically:</s-text> on by default. The customer
            doesn't have to type the code at checkout.
          </s-list-item>
        </s-unordered-list>

        <s-heading>Turn it off</s-heading>
        <s-paragraph>
          Go to Online Store → Themes → Customize → App embeds, switch <s-text type="strong">Decay</s-text> off and
          click Save. Codes that were already issued keep working at checkout. Uninstalling Decay removes the embed
          from all themes automatically.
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
