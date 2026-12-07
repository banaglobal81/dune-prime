import { notFound } from "next/navigation";

import { DEFAULT_LANGUAGE, LANGUAGES, type LanguageCode } from "../languages";
import { isLocale } from "./locale";

/** Params of the pages under `app/[locale]/`. */
export interface LocaleParams {
  params: Promise<{ locale: string }>;
}

/** The languages served under their own URL prefix: every ready one except English. */
export function prefixedLocaleParams(): { locale: LanguageCode }[] {
  return LANGUAGES.filter((l) => l.available && l.code !== DEFAULT_LANGUAGE).map((l) => ({
    locale: l.code,
  }));
}

/** The language of the URL being rendered; anything else is a 404. */
export async function localeFromParams({ params }: LocaleParams): Promise<LanguageCode> {
  const { locale } = await params;
  if (!isLocale(locale) || locale === DEFAULT_LANGUAGE) notFound();
  return locale;
}
