// Klaviyo Events API. The merchant's flow is triggered by the custom metric
// "Decay code issued" and the email uses {{ event.code }}.
export const KLAVIYO_METRIC = "Decay code issued";
const REVISION = "2024-10-15";

export type KlaviyoResult = { ok: true } | { ok: false; status: number; message: string };

export async function sendKlaviyoEvent(
  apiKey: string,
  email: string,
  properties: Record<string, unknown>,
  uniqueId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KlaviyoResult> {
  const res = await fetchImpl("https://a.klaviyo.com/api/events", {
    method: "POST",
    headers: {
      Authorization: `Klaviyo-API-Key ${apiKey}`,
      revision: REVISION,
      "Content-Type": "application/vnd.api+json",
      Accept: "application/vnd.api+json",
    },
    body: JSON.stringify({
      data: {
        type: "event",
        attributes: {
          properties,
          ...(uniqueId ? { unique_id: uniqueId } : {}),
          metric: { data: { type: "metric", attributes: { name: KLAVIYO_METRIC } } },
          profile: { data: { type: "profile", attributes: { email } } },
        },
      },
    }),
  });
  if (res.status === 202 || res.ok) return { ok: true };
  let message = res.statusText;
  try {
    const body: any = await res.json();
    message = body?.errors?.[0]?.detail || message;
  } catch {
    /* ignore */
  }
  return { ok: false, status: res.status, message };
}
