import { redirect } from "react-router";

import { SITE_URL } from "./site";

/**
 * Marketing and legal pages answer on the public domain only: visits to the
 * Render address are sent there (301), so old links keep working.
 */
export function toPublicSite(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host;
  if (host.endsWith(".onrender.com") && !url.searchParams.get("shop")) {
    throw redirect(`${SITE_URL}${url.pathname}${url.search}`, 301);
  }
}
