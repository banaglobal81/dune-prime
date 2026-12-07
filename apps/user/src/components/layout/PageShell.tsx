import type { ReactNode } from "react";

import { siteConfig } from "@/config/site";
import { localizedPath, type RouteKey } from "@/lib/i18n/routes";
import { type LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { AnnouncementBanner } from "./AnnouncementBanner";
import { CookieConsent } from "./CookieConsent";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

interface PageShellProps {
  locale: LanguageCode;
  route: RouteKey;
  dict: Catalog;
  children: ReactNode;
}

/** Skip link, optional banner, header, main content, footer and cookie banner, shared by every page. */
export function PageShell({ locale, route, dict, children }: PageShellProps) {
  return (
    <>
      <a className="skip-link" href="#main">
        {dict.nav.skipToContent}
      </a>
      {siteConfig.features.banner ? <AnnouncementBanner locale={locale} dict={dict} /> : null}
      <SiteHeader locale={locale} route={route} dict={dict} />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter locale={locale} dict={dict} />
      <ScrollReveal />
      <CookieConsent copy={dict.cookies} privacyHref={localizedPath(locale, "privacy")} />
    </>
  );
}
