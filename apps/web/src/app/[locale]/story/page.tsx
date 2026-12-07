import type { Metadata } from "next";

import { StoryPage } from "@/components/pages/StoryPage";
import { localeFromParams, type LocaleParams } from "@/lib/i18n/params";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeFromParams(props);
  return buildPageMetadata(locale, "story", getStrings(locale));
}

export default async function Page(props: LocaleParams) {
  return <StoryPage locale={await localeFromParams(props)} />;
}
