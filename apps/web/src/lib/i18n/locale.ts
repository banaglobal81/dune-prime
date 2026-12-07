import { LANGUAGES, type LanguageCode } from "../languages";

/** Cookie that remembers the visitor's language (written by the language menu). */
export const LOCALE_COOKIE = "duneprime_locale";
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 31536000;

export function isLocale(value: string | null | undefined): value is LanguageCode {
  return LANGUAGES.some((l) => l.code === value && l.available);
}

/** The cookie string the browser stores when the visitor picks a language. */
export function localeCookie(code: LanguageCode): string {
  return `${LOCALE_COOKIE}=${code}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
}
