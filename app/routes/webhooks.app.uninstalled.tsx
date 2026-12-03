import type { ActionFunctionArgs } from "react-router";
import { authenticate, sessionStorage } from "../shopify.server";
import { q } from "../db.server";

// The shop's sessions are removed right away. Its settings and codes stay until
// Shopify sends shop/redact (48 hours later), so a quick reinstall loses nothing.
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);

  const sessions = await sessionStorage.findSessionsByShop(shop);
  if (sessions.length) await sessionStorage.deleteSessions(sessions.map((s) => s.id));
  await q("UPDATE decay_shop SET uninstalled_at = now() WHERE shop = $1", [shop]);

  return new Response();
};
