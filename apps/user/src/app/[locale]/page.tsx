import type { Metadata } from "next";

import { HomePage } from "@/components/pages/HomePage";
import { localeFromParams, type LocaleParams } from "@/lib/i18n/params";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeFromParams(props);
  return buildPageMetadata(locale, "home", getStrings(locale));
}

export default async function Page(props: LocaleParams) {
  return <HomePage locale={await localeFromParams(props)} />;
}
