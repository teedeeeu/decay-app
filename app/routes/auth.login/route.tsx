import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";

export const meta = () => [{ title: "Open Decay from Shopify" }, { name: "robots", content: "noindex" }];

import { login } from "../../shopify.server";
import { publisher } from "../../lib/publisher.server";

// Merchants never type their shop address (App Store requirement 2.3.1).
// Shopify always opens the app with ?shop=…; then we start OAuth right away.
// Anyone landing here without it is pointed to the Shopify admin / App Store.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  if (url.searchParams.get("shop")) await login(request); // throws a redirect into OAuth
  return { appStoreUrl: publisher().appStoreUrl || "/" };
};

export default function Auth() {
  const { appStoreUrl } = useLoaderData<typeof loader>();
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 520, margin: "15vh auto", padding: 24, lineHeight: 1.5 }}>
      <h1 style={{ fontSize: 24 }}>Open Decay from Shopify</h1>
      <p>
        Decay runs inside your Shopify admin. Open it from <strong>Apps → Decay</strong> in your admin, or install it
        from the Shopify App Store.
      </p>
      <p>
        <a href={appStoreUrl}>Get Decay on the Shopify App Store</a>
      </p>
    </main>
  );
}
