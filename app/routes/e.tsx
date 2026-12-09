import type { ActionFunctionArgs } from "react-router";

import { recordEvent } from "../lib/analytics.server";

// Website statistics collector (POST only). Never fails loudly.
export const action = async ({ request }: ActionFunctionArgs) => {
  try {
    await recordEvent(request);
  } catch (err) {
    console.error("site stats", err);
  }
  return new Response(null, { status: 204 });
};

export const loader = () => new Response(null, { status: 405 });
