import type { Metadata } from "next";

import { StayPage } from "@/components/pages/StayPage";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

const LOCALE = "en";

export const metadata: Metadata = buildPageMetadata(LOCALE, "stay", getStrings(LOCALE));

export default function Page() {
  return <StayPage locale={LOCALE} />;
}
