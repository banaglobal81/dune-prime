import type { Metadata } from "next";

import { VouchersPage } from "@/components/pages/VouchersPage";
import { getStrings } from "@/lib/i18n/server";
import { buildPageMetadata } from "@/lib/seo";

const LOCALE = "en";

export const metadata: Metadata = buildPageMetadata(LOCALE, "vouchers", getStrings(LOCALE));

export default function Page() {
  return <VouchersPage locale={LOCALE} />;
}
