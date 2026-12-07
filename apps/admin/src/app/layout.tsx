import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { strings } from "@/lib/strings";

export const metadata: Metadata = {
  title: strings.appName,
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
