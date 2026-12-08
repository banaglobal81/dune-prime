import type { Metadata } from "next";

import { PolicyPage } from "@/components/pages/PolicyPage";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

const LOCALE = "en";

export const metadata: Metadata = buildPageMetadata(LOCALE, "privacy", getStrings(LOCALE));

export default function Page() {
  return <PolicyPage locale={LOCALE} route="privacy" />;
}
