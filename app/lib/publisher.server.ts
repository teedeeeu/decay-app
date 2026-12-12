// Who publishes the app: shown on the landing page footer and the public
// privacy, terms and support pages. Set these on Render (Environment).
export function publisher() {
  return {
    name: process.env.PUBLISHER_NAME || "[PUBLISHER NAME]",
    email: process.env.SUPPORT_EMAIL || "[SUPPORT EMAIL]",
    address: process.env.PUBLISHER_ADDRESS || "[BUSINESS ADDRESS]",
    // Belgian enterprise number / VAT, e.g. BE 0123.456.789
    vat: process.env.PUBLISHER_VAT || "",
    // The App Store listing once it's live, e.g. https://apps.shopify.com/decay
    appStoreUrl: process.env.APP_STORE_URL || "https://apps.shopify.com/decay",
  };
}
