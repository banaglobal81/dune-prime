/**
 * Analytics (GA4). Nothing is loaded until the visitor accepts analytics cookies in the
 * cookie banner (Developer Handoff v4.4, Phase 1 · Trust). Until then `trackEvent` is a no-op,
 * so call sites never need to check consent themselves.
 */

type AnalyticsEvent =
  | { name: "generate_lead"; params: { inquirer_type: string; locale: string } }
  | { name: "whatsapp_click"; params: { location: string } };

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function trackEvent(event: AnalyticsEvent): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", event.name, event.params);
}

/** Loads GA4 once. Only call after the visitor has accepted analytics cookies. */
export function loadAnalytics(measurementId: string): void {
  if (!measurementId || typeof window === "undefined" || window.gtag) return;

  window.dataLayer = window.dataLayer ?? [];
  // gtag.js reads the `arguments` object, so this must stay a classic function.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", measurementId);

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

/** Removes GA4 cookies after consent is withdrawn (_ga, _ga_<id>). */
export function clearAnalyticsCookies(): void {
  const host = window.location.hostname;
  const domains = ["", host, `.${host.replace(/^www\./, "")}`];
  for (const name of document.cookie.split(";").map((c) => c.split("=")[0].trim())) {
    if (!name.startsWith("_ga")) continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ""}`;
    }
  }
}
