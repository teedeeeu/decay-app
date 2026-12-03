import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { hashEmail } from "../lib/codes.server";
import { countCustomerCodes, deleteCustomerCodes, deleteShopData } from "../lib/shops.server";

// Mandatory privacy webhooks. Decay stores, per customer, only a SHA-256 hash
// of their email next to the discount code they received.
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);
  const email: string | undefined = (payload as any)?.customer?.email;

  switch (topic) {
    case "CUSTOMERS_DATA_REQUEST": {
      const n = email ? await countCustomerCodes(shop, hashEmail(email)) : 0;
      // The merchant receives the data request; we log what we hold so it can be reported.
      console.log(`[decay] data request for ${shop}: ${n} issued code record(s) linked to this customer`);
      break;
    }
    case "CUSTOMERS_REDACT": {
      const n = email ? await deleteCustomerCodes(shop, hashEmail(email)) : 0;
      console.log(`[decay] redacted ${n} code record(s) for a customer of ${shop}`);
      break;
    }
    case "SHOP_REDACT":
      await deleteShopData(shop);
      console.log(`[decay] deleted all data for ${shop}`);
      break;
  }
  return new Response();
};
