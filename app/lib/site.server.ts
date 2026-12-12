import { redirect } from "react-router";

import { SITE_URL } from "./site";

/**
 * Marketing and legal pages answer on the public domain only: visits to the
 * Render address and on www. are sent to the bare domain (301), so there is one
 * address per page and old links keep working.
 */
/**
 * True when the Shopify admin is loading us (the embedded app), as opposed to
 * a normal website visit. Shopify adds these parameters when it opens the app,
 * and browsers mark requests made inside a frame.
 */
export function isShopifyEmbeddedRequest(request: Request) {
  const p = new URL(request.url).searchParams;
  if (["shop", "host", "embedded", "id_token", "hmac"].some((k) => p.has(k))) return true;
  return request.headers.get("sec-fetch-dest") === "iframe";
}

export function toPublicSite(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host;
  const toApex = host.startsWith("www.") || host.endsWith(".onrender.com");
  if (toApex && !isShopifyEmbeddedRequest(request)) {
    throw redirect(`${SITE_URL}${url.pathname}${url.search}`, 301);
  }
}
