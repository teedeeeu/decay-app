import { useLoaderData } from "react-router";
import { publisher } from "../lib/publisher.server";
import { SITE_URL } from "../lib/site";
import { toPublicSite } from "../lib/site.server";

// Public privacy policy, linked from the App Store listing: https://getdecay.site/privacy
export const loader = async ({ request }: { request: Request }) => {
  toPublicSite(request);
  return ({ ...publisher(), updated: "9 December 2026" });
};

export const meta = () => [
  { title: "Privacy policy – Decay" },
  { name: "description", content: "How Decay, the time-based discount code app for Shopify, handles store and customer data, and how to reach us." },
  { tagName: "link", rel: "canonical", href: `${SITE_URL}/privacy` },
  { property: "og:title", content: "Privacy policy – Decay" },
  { property: "og:description", content: "How Decay, the time-based discount code app for Shopify, handles store and customer data, and how to reach us." },
  { property: "og:url", content: `${SITE_URL}/privacy` },
  { property: "og:image", content: `${SITE_URL}/og.png` },
  { property: "og:site_name", content: "Decay" },
  { tagName: "link", rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
]

export default function Privacy() {
  const p = useLoaderData<typeof loader>();
  return (
    <main style={page}>
      <p><a href="/">← Decay</a></p>
      <h1>Decay – privacy policy</h1>
      <p>Last updated: {p.updated}</p>
      <p>
        Decay is a Shopify app published by {p.name} ({p.address}{p.vat ? `, enterprise / VAT no. ${p.vat}` : ""}). It lets merchants create discount codes whose
        value drops over time. This policy explains what Decay stores, why, and for how long.
      </p>

      <h2>What we store about merchants</h2>
      <ul>
        <li>The shop's myshopify.com domain and the access token Shopify issues when the app is installed.</li>
        <li>App settings: linked signup forms, display options and limits.</li>
        <li>The merchant's Klaviyo private API key, if they connect Klaviyo. It is stored encrypted (AES-256-GCM).</li>
      </ul>

      <h2>What we store about the merchant's customers</h2>
      <ul>
        <li>
          When a customer signs up through a form linked to Decay, we store a one-way SHA-256 hash of their email
          address, the discount code issued to them and the time it was issued. The hash prevents the same customer
          from getting two codes; we do not store the email address itself.
        </li>
        <li>
          To deliver the code, Decay sends the email address and the code to the merchant's own Klaviyo account as an
          event. Klaviyo is chosen and controlled by the merchant.
        </li>
        <li>Decay does not read customer orders, addresses, phone numbers or payment information.</li>
      </ul>

      <h2>Discount settings</h2>
      <p>
        Discount settings are stored on the merchant's Shopify store, in the discount itself. The value of a code is
        worked out by Shopify at checkout.
      </p>

      <h2>Where data is processed</h2>
      <p>
        The app runs on Render (servers and database in Frankfurt, Germany). Shopify and, if connected, Klaviyo
        process data under their own terms.
      </p>

      <h2>This website</h2>
      <p>
        This website sets no cookies and uses no third-party analytics or advertising tools. To see how the site is
        used, we count page views and clicks on links and buttons ourselves, without cookies. For each visit we keep
        the page, the button or link clicked, the referring website, any campaign tags in the link (utm_…), the
        device type and browser family, and the country (looked up from the IP address on our own server at the
        moment of the visit). To tell visitors apart within one day we store a one-way hash of your IP
        address and browser, combined with a secret that changes every day, so a visitor can't be recognised on
        another day or identified. We never store the IP address itself in these statistics, and we delete them
        after about 13 months. Our hosting provider keeps standard server logs (such as IP addresses) for a short
        time for security. Fonts are served from our own server.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>When a merchant uninstalls Decay, their access tokens are deleted immediately.</li>
        <li>
          All of the shop's data (settings, Klaviyo key, issued-code records) is deleted when Shopify sends its
          shop/redact request, 48 hours after uninstall.
        </li>
        <li>A customer's records are deleted when the merchant receives and forwards a deletion request through Shopify.</li>
      </ul>

      <h2>Your rights</h2>
      <p>
        Customers should contact the store they signed up with. Merchants can contact us at{" "}
        <a href={`mailto:${p.email}`}>{p.email}</a> to access, correct or delete their data.
      </p>

      <h2>Changes</h2>
      <p>We will update the date above when this policy changes.</p>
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
