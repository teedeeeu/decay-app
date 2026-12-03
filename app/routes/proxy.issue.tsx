import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { handleIssue } from "../lib/storefront.server";

// POST https://<shop>/apps/decay/issue (via the App Proxy)
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.public.appProxy(request);
  if (!session) return Response.json({ ok: false, error: "app_not_installed" }, { status: 401, headers: noStore });
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    /* handled as invalid input */
  }
  const result = await handleIssue({
    shop: session.shop,
    admin: admin ? (query, opts) => admin.graphql(query, opts) : undefined,
    body,
  });
  return Response.json(result.body, { status: result.status, headers: noStore });
};

export const loader = async (_args: LoaderFunctionArgs) =>
  Response.json({ ok: false, error: "method_not_allowed" }, { status: 405, headers: noStore });

const noStore = { "Cache-Control": "no-store" };
