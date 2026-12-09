import { redirect } from "react-router";

import { SITE_URL } from "./site";

/**
 * Marketing and legal pages answer on the public domain only: visits to the
 * Render address and on www. are sent to the bare domain (301), so there is one
 * address per page and old links keep working.
 */
export function toPublicSite(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host;
  const toApex = host.startsWith("www.") || host.endsWith(".onrender.com");
  if (toApex && !url.searchParams.get("shop")) {
    throw redirect(`${SITE_URL}${url.pathname}${url.search}`, 301);
  }
}
