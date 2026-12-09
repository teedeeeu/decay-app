import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation } from "react-router";

import { TRACKER } from "./lib/tracker";

// Public website pages only, never the Shopify admin app or the stats page.
const PRIVATE = /^\/(app|auth|proxy|webhooks|stats)(\/|$)/;

export default function App() {
  const { pathname } = useLocation();
  const track = !PRIVATE.test(pathname);
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <style>{"html,body{margin:0}"}</style>
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        <ScrollRestoration />
        <Scripts />
        {track ? <script dangerouslySetInnerHTML={{ __html: TRACKER }} /> : null}
      </body>
    </html>
  );
}
