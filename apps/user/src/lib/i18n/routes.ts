/**
 * Page URLs per language. English is served at the root ("/"), every other language under
 * its own prefix ("/ko/"), so each version is a static page that search engines can index.
 *
 * To add a language: add it to `lib/languages.ts`, add a catalog here in `lib/i18n/`,
 * and add a flag in `components/layout/Flag.tsx`. The pages in `app/[locale]/` follow the list.
 */
import { DEFAULT_LANGUAGE, type LanguageCode } from "../languages";

/** Every page of the site, as a path relative to the language root. */
export const ROUTES = {
  home: "/",
  story: "/story/",
  portfolio: "/portfolio/",
  privacy: "/privacy/",
  vouchers: "/vouchers/",
  stay: "/stay/",
  terms: "/terms/",
  login: "/login/",
  signup: "/signup/",
  account: "/account/",
  forgot: "/forgot-password/",
  reset: "/reset-password/",
  verify: "/verify-email/",
  google: "/signup/google/",
} as const;
export type RouteKey = keyof typeof ROUTES;

/** Pages kept out of search results and the sitemap. */
export const UNLISTED_ROUTES: readonly RouteKey[] = [
  "login",
  "signup",
  "account",
  "forgot",
  "reset",
  "verify",
  "google",
];

/** Builds a language-aware path, e.g. ("ko", "story") → "/ko/story/", ("en", "home", "contact") → "/#contact". */
export function localizedPath(locale: LanguageCode, route: RouteKey, hash?: string): string {
  const prefix = locale === DEFAULT_LANGUAGE ? "" : `/${locale}`;
  const path = `${prefix}${ROUTES[route]}`;
  return hash ? `${path}#${hash}` : path;
}
