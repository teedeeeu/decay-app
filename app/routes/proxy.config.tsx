import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { handleConfig } from "../lib/storefront.server";

// GET https://<shop>/apps/decay/config (via the App Proxy)
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);
  if (!session) return Response.json({ forms: [] }, { status: 200, headers: noStore });
  const result = await handleConfig(session.shop);
  return Response.json(result.body, { status: result.status, headers: noStore });
};

const noStore = { "Cache-Control": "no-store" };
