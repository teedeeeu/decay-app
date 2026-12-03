// Who publishes the app: shown on the public privacy and support pages.
// Set these on Render (Environment) before submitting to the App Store.
export function publisher() {
  return {
    name: process.env.PUBLISHER_NAME || "[PUBLISHER NAME]",
    email: process.env.SUPPORT_EMAIL || "[SUPPORT EMAIL]",
    address: process.env.PUBLISHER_ADDRESS || "[BUSINESS ADDRESS]",
  };
}
