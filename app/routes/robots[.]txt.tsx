import { SITE_URL } from "../lib/site";

// Public site is indexable; the Shopify admin app, sign-in, proxy and webhooks are not.
export const loader = () =>
  new Response(
    [
      "User-agent: *",
      "Allow: /",
      "Disallow: /app",
      "Disallow: /auth",
      "Disallow: /proxy",
      "Disallow: /webhooks",
      "Disallow: /stats",
      "Disallow: /e",
      "",
      `Sitemap: ${SITE_URL}/sitemap.xml`,
      "",
    ].join("\n"),
    { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } },
  );
