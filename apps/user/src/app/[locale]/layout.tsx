import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { RootDocument } from "@/components/layout/RootDocument";
import { localeFromParams, prefixedLocaleParams, type LocaleParams } from "@/lib/i18n/params";
import { getStrings } from "@/lib/i18n/server";
import { buildLayoutMetadata } from "@/lib/seo";

/** One static copy of these pages per language in `lib/languages.ts`. */
export const generateStaticParams = prefixedLocaleParams;
export const dynamicParams = false;

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeFromParams(props);
  return buildLayoutMetadata(locale, getStrings(locale));
}

export const viewport: Viewport = {
  themeColor: "#e9e9eb",
  viewportFit: "cover",
};

export default async function Layout({
  children,
  ...props
}: LocaleParams & { children: ReactNode }) {
  return <RootDocument locale={await localeFromParams(props)}>{children}</RootDocument>;
}
