import type { Metadata } from "next";

import { HomePage } from "@/components/pages/HomePage";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

const LOCALE = "zh";

export const metadata: Metadata = buildPageMetadata(LOCALE, "home", getStrings(LOCALE));

export default function Page() {
  return <HomePage locale={LOCALE} />;
}
