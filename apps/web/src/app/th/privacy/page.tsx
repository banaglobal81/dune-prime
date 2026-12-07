import type { Metadata } from "next";

import { PrivacyPage } from "@/components/pages/PrivacyPage";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

const LOCALE = "th";

export const metadata: Metadata = buildPageMetadata(LOCALE, "privacy", getStrings(LOCALE));

export default function Page() {
  return <PrivacyPage locale={LOCALE} />;
}
