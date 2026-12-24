type DataLayerWindow = { dataLayer?: Record<string, unknown>[] };

/** The page a confirmed lead lands on. Its conversion tags fire on that page's (full) load. */
export const THANK_YOU_PATH = "/thank-you";

/**
 * Set by the form just before it opens the thank-you page, and removed by proxy.ts when the page is
 * served. Without it the page sends the visitor home, so opening it directly, reloading it or coming
 * back to it later records no second conversion.
 */
export const LEAD_COOKIE = "jis_lead";

/** Ad click and campaign parameters that the thank-you address keeps (gclid, gbraid, utm_source, …). */
export const AD_PARAM = /^(gclid|gbraid|wbraid|dclid|fbclid|msclkid|gad_[a-z_]+|utm_[a-z_]+)$/;

/** Where app/layout.tsx keeps the landing page's ad parameters for this tab. */
export const AD_PARAMS_KEY = "jis-ad-params";

/**
 * Push the generate_lead event to Google Tag Manager. Resolves once Tag Manager has run the tags for
 * it (eventCallback), or after `timeout` ms when Tag Manager is slow or blocked, so a page load that
 * follows does not cut those tags off.
 */
export function trackLead(form: string, extra: Record<string, string> = {}, timeout = 2000): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const w = window as unknown as DataLayerWindow;
  const dataLayer = (w.dataLayer = w.dataLayer || []);
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeout + 500);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    dataLayer.push({ event: "generate_lead", form_name: form, ...extra, eventCallback: done, eventTimeout: timeout });
  });
}

/**
 * Open the thank-you page with a full page load (never router navigation), after the server confirmed
 * the lead. The address keeps the ad parameters of this page, or else of the page this visit landed on;
 * cookies (such as the ad click cookies) are kept as they are.
 */
export function openThankYouPage() {
  const params = new URLSearchParams();
  const keep = (query: string) =>
    new URLSearchParams(query).forEach((value, name) => {
      if (AD_PARAM.test(name)) params.append(name, value);
    });
  keep(window.location.search);
  if (!params.size) {
    try {
      keep(sessionStorage.getItem(AD_PARAMS_KEY) || "");
    } catch {
      // Storage can be unavailable (private mode); the ad cookies still carry the click.
    }
  }
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LEAD_COOKIE}=1; Max-Age=600; Path=${THANK_YOU_PATH}; SameSite=Lax${secure}`;
  const query = params.toString();
  window.location.assign(query ? `${THANK_YOU_PATH}?${query}` : THANK_YOU_PATH);
}

/** Contact clicks are engagement events, separate from confirmed form leads. */
export function trackContact(action: "call" | "whatsapp" | "quote", service: string, placement: string) {
  if (typeof window === "undefined") return;
  const w = window as unknown as DataLayerWindow;
  w.dataLayer = w.dataLayer || [];
  const events = { call: "click_to_call", whatsapp: "whatsapp_click", quote: "quote_click" };
  w.dataLayer.push({
    event: events[action],
    service,
    placement,
    page_path: window.location.pathname,
  });
}
