const events = new Set(["page_view", "demo_cta_click", "generate_lead"]);
const approved = { source: "meta", medium: "paid_social", campaign: "invoice_demo", content: "retail_a" };

export async function collectAnalytics(event, secret, transport) {
  if (!secret || !event || !events.has(event.name) || typeof event.client !== "string" ||
      !/^\d{1,10}\.\d{1,10}$/.test(event.client)) return;
  if (!Number.isSafeInteger(event.session_id) || event.session_id < 1 ||
      !Number.isSafeInteger(event.engagement_time_msec) ||
      event.engagement_time_msec < 1 || event.engagement_time_msec > 1800000) return;
  const params = {
    page_location: "https://criticbill.vercel.app/",
    session_id: event.session_id,
    engagement_time_msec: event.engagement_time_msec,
  };
  for (const [key, value] of Object.entries(approved))
    if (event.campaign?.[key] === value) params[key] = value;
  const url = new URL("https://www.google-analytics.com/mp/collect");
  url.searchParams.set("measurement_id", "G-XEK3SGSEFE");
  url.searchParams.set("api_secret", secret);
  await transport(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(3000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: event.client,
      consent: { ad_user_data: "DENIED", ad_personalization: "DENIED" },
      events: [{ name: event.name, params }],
    }),
  });
}
