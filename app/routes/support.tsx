import { useLoaderData } from "react-router";
import { publisher } from "../lib/publisher.server";
import { SITE_URL } from "../lib/site";
import { toPublicSite } from "../lib/site.server";

// Public support page, linked from the App Store listing: https://getdecay.site/support
export const loader = async ({ request }: { request: Request }) => {
  toPublicSite(request);
  return publisher();
};

export const meta = () => [
  { title: "Support – Decay" },
  { name: "description", content: "Help with Decay: setup, signup forms, Klaviyo and common questions about time-based discount codes on Shopify." },
  { tagName: "link", rel: "canonical", href: `${SITE_URL}/support` },
  { property: "og:title", content: "Support – Decay" },
  { property: "og:description", content: "Help with Decay: setup, signup forms, Klaviyo and common questions about time-based discount codes on Shopify." },
  { property: "og:url", content: `${SITE_URL}/support` },
  { property: "og:image", content: `${SITE_URL}/og.png` },
  { property: "og:site_name", content: "Decay" },
  { tagName: "link", rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
]

export default function Support() {
  const p = useLoaderData<typeof loader>();
  return (
    <main style={page}>
      <p><a href="/">← Decay</a></p>
      <h1>Decay – support</h1>
      <p>
        Email <a href={`mailto:${p.email}`}>{p.email}</a> with your store's myshopify.com address and what you were
        trying to do. We answer within two working days.
      </p>
      <h2>Common questions</h2>
      <h3>The code gives no discount</h3>
      <p>
        For a fixed schedule, check that the first step has started and that the discount's start date matches it.
        For per-customer codes, check that the code hasn't expired ("Code valid for") and that the cart has products
        the discount applies to.
      </p>
      <h3>The signup form shows {"{DECAY_CODE}"} instead of a code</h3>
      <p>
        Turn on the Decay app embed in your theme (Online Store → Themes → Customize → App embeds), and link the form
        in Decay → Signup forms.
      </p>
      <h3>Customers don't receive the code by email</h3>
      <p>
        In Klaviyo, the flow must be triggered by the metric "Decay code issued" and the email must contain{" "}
        {"{{ event.code }}"}. Send a test event from Decay → Settings.
      </p>
      <h3>New signups stopped getting codes</h3>
      <p>The free plan includes 50 new per-customer codes a month. Upgrade in Decay → Home → Plan for unlimited codes.</p>
    </main>
  );
}

const page = {
  maxWidth: 720,
  margin: "0 auto",
  padding: "48px 24px",
  fontFamily: "system-ui, -apple-system, sans-serif",
  lineHeight: 1.6,
  color: "#1a1a1a",
} as const;
