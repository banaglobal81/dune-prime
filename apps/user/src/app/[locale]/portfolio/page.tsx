import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PortfolioPage } from "@/components/pages/PortfolioPage";
import { siteConfig } from "@/config/site";
import { localeFromParams, type LocaleParams } from "@/lib/i18n/params";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

// Off until features.portfolio is enabled (3+ homes with real photos).
export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  if (!siteConfig.features.portfolio) return { robots: { index: false, follow: false } };
  const locale = await localeFromParams(props);
  return buildPageMetadata(locale, "portfolio", getStrings(locale));
}

export default async function Page(props: LocaleParams) {
  if (!siteConfig.features.portfolio) notFound();
  return <PortfolioPage locale={await localeFromParams(props)} />;
}
