/** Push a conversion event to Google Tag Manager's dataLayer (no-op if GTM hasn't loaded). */
export function trackLead(form: string, extra: Record<string, string> = {}) {
  if (typeof window === "undefined") return;
  const w = window as unknown as { dataLayer?: Record<string, unknown>[] };
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push({ event: "generate_lead", form_name: form, ...extra });
}

/** Contact clicks are engagement events, separate from confirmed form leads. */
export function trackContact(action: "call" | "whatsapp" | "quote", service: string, placement: string) {
  if (typeof window === "undefined") return;
  const w = window as unknown as { dataLayer?: Record<string, unknown>[] };
  w.dataLayer = w.dataLayer || [];
  const events = { call: "click_to_call", whatsapp: "whatsapp_click", quote: "quote_click" };
  w.dataLayer.push({
    event: events[action],
    service,
    placement,
    page_path: window.location.pathname,
  });
}
