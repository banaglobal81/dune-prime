import type { Metadata } from "next";

import { StoryPage } from "@/components/pages/StoryPage";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

const LOCALE = "th";

export const metadata: Metadata = buildPageMetadata(LOCALE, "story", getStrings(LOCALE));

export default function Page() {
  return <StoryPage locale={LOCALE} />;
}
