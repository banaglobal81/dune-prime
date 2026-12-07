import type { Metadata } from "next";

import { PrivacyPage } from "@/components/pages/PrivacyPage";
import { localeFromParams, type LocaleParams } from "@/lib/i18n/params";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeFromParams(props);
  return buildPageMetadata(locale, "privacy", getStrings(locale));
}

export default async function Page(props: LocaleParams) {
  return <PrivacyPage locale={await localeFromParams(props)} />;
}
