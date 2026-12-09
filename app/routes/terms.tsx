import { useLoaderData } from "react-router";
import { publisher } from "../lib/publisher.server";
import { SITE_URL } from "../lib/site";
import { toPublicSite } from "../lib/site.server";

// Public terms of service: https://getdecay.site/terms
export const loader = async ({ request }: { request: Request }) => {
  toPublicSite(request);
  return ({ ...publisher(), updated: "3 December 2026" });
};

export const meta = () => [
  { title: "Terms of service – Decay" },
  { name: "description", content: "The terms for using Decay, the time-based discount code app for Shopify." },
  { tagName: "link", rel: "canonical", href: `${SITE_URL}/terms` },
  { property: "og:title", content: "Terms of service – Decay" },
  { property: "og:description", content: "The terms for using Decay, the time-based discount code app for Shopify." },
  { property: "og:url", content: `${SITE_URL}/terms` },
  { property: "og:image", content: `${SITE_URL}/og.png` },
  { property: "og:site_name", content: "Decay" },
  { tagName: "link", rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
]

export default function Terms() {
  const p = useLoaderData<typeof loader>();
  return (
    <main style={page}>
      <p><a href="/">← Decay</a></p>
      <h1>Decay – terms of service</h1>
      <p>Last updated: {p.updated}</p>
      <p>
        These terms apply to the Decay Shopify app, provided by {p.name} ({p.address}
        {p.vat ? `, enterprise / VAT no. ${p.vat}` : ""}). By installing Decay you agree to them.
      </p>

      <h2>1. The service</h2>
      <p>
        Decay lets merchants create Shopify discount codes whose value changes over time, and issues unique codes to
        customers who sign up through linked forms. Features are described on this website and in the app.
      </p>

      <h2>2. Plans and billing</h2>
      <p>
        Decay has a free plan and paid plans. Paid plans are billed by Shopify on the merchant's Shopify invoice, in
        USD, and renew until cancelled. Uninstalling the app cancels the subscription. Shopify's billing terms apply to
        charges and refunds. We may change prices with at least 30 days' notice; a price change needs the merchant's
        approval in Shopify before it applies.
      </p>

      <h2>3. Merchant responsibilities</h2>
      <ul>
        <li>Setting discount values, dates, limits and eligibility, and checking them before going live.</li>
        <li>Having a lawful basis and consent to email customers, and following consumer and advertising rules
          that apply to discounts in the merchant's markets.</li>
        <li>Keeping their Klaviyo account and API key secure.</li>
      </ul>

      <h2>4. How discount values are applied</h2>
      <p>
        The value of a code is calculated by Shopify at checkout using the store's time zone. Per-customer steps switch
        in 2-hour blocks and never before the time set. Codes already issued keep working if our servers are
        unavailable; new codes can't be issued during that time.
      </p>

      <h2>5. Availability and changes</h2>
      <p>
        We aim to keep Decay available but don't guarantee uninterrupted service. We may improve or change features;
        we'll give notice before removing a feature that paid plans rely on.
      </p>

      <h2>6. Liability</h2>
      <p>
        Decay is provided "as is". To the extent the law allows, our total liability for any claim is limited to the
        fees paid for Decay in the 12 months before the claim. We are not liable for lost profits or indirect damage,
        including discounts granted because of a merchant's own configuration. Nothing in these terms limits liability
        that can't be limited by law.
      </p>

      <h2>7. Data</h2>
      <p>
        How we handle data is described in the <a href="/privacy">privacy policy</a>. For customer data processed on a
        merchant's behalf, we act as the merchant's processor.
      </p>

      <h2>8. Ending use</h2>
      <p>
        Merchants can stop using Decay at any time by uninstalling it. We may suspend a store that abuses the service
        or breaks these terms, after notice where possible.
      </p>

      <h2>9. Law</h2>
      <p>These terms are governed by Belgian law. Courts of the publisher's registered seat have jurisdiction, unless
        mandatory law says otherwise.</p>

      <h2>Contact</h2>
      <p><a href={`mailto:${p.email}`}>{p.email}</a></p>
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
