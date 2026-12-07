import "@fontsource-variable/noto-sans-thai/wght.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { RootDocument } from "@/components/layout/RootDocument";
import { getStrings } from "@/lib/i18n/server";
import { buildLayoutMetadata } from "@/lib/seo";

const LOCALE = "th";

export const metadata: Metadata = buildLayoutMetadata(LOCALE, getStrings(LOCALE));

export const viewport: Viewport = {
  themeColor: "#e9e9eb",
  viewportFit: "cover",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootDocument locale={LOCALE}>{children}</RootDocument>;
}
