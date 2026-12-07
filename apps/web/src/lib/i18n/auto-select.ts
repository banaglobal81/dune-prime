/**
 * Picks the visitor's language on the English pages: cookie first, then the browser's
 * preference, then English. The site is static, so this runs in the browser, before the
 * page is painted. Language URLs ("/ko/") are an explicit choice and are never redirected.
 *
 * The function is inlined into the HTML as source text, so it must not use anything
 * outside its own body and parameters.
 */
export function autoSelectLanguage(
  codes: readonly string[],
  defaultCode: string,
  cookieName: string,
  firstTouchKey: string,
): void {
  const saved = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  let code = saved && codes.includes(saved) ? saved : undefined;
  if (!code) {
    for (const tag of navigator.languages ?? [navigator.language]) {
      const base = String(tag).toLowerCase().split("-")[0]!;
      if (codes.includes(base)) {
        code = base;
        break;
      }
    }
  }
  if (!code || code === defaultCode) return;

  // The redirect would replace the referrer with our own page, so record where the visit
  // came from first (read by services/inquiry/attribution).
  try {
    if (!sessionStorage.getItem(firstTouchKey)) {
      const params = new URLSearchParams(location.search);
      const utm: Record<string, string> = {};
      for (const key of ["source", "medium", "campaign", "term", "content"]) {
        const value = params.get("utm_" + key);
        if (value) utm[key] = value.slice(0, 200);
      }
      sessionStorage.setItem(firstTouchKey, JSON.stringify({ referrer: document.referrer, utm }));
    }
  } catch {
    // Storage unavailable: the redirect still works.
  }
  location.replace("/" + code + location.pathname + location.search + location.hash);
}
