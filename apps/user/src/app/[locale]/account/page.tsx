import type { Metadata } from "next";

import { AccountPage } from "@/components/pages/AccountPages";
import { localeFromParams, type LocaleParams } from "@/lib/i18n/params";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeFromParams(props);
  return buildPageMetadata(locale, "account", getStrings(locale));
}

export default async function Page(props: LocaleParams) {
  return <AccountPage locale={await localeFromParams(props)} route="account" />;
}
