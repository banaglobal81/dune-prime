import type { Metadata } from "next";

import { AccountPage } from "@/components/pages/AccountPages";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

const LOCALE = "en";

export const metadata: Metadata = buildPageMetadata(LOCALE, "forgot", getStrings(LOCALE));

export default function Page() {
  return <AccountPage locale={LOCALE} route="forgot" />;
}
