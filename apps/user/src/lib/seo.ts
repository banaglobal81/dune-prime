import type { Metadata } from "next";

import { cdnUrl } from "@/lib/cdn";
import { siteConfig } from "@/config/site";
import { localizedPath, UNLISTED_ROUTES, type RouteKey } from "@/lib/i18n/routes";
import { DEFAULT_LANGUAGE, languageByCode, LANGUAGES, type LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import { vouchersOnSale } from "@/lib/vouchers-on-sale";

const OG_IMAGE: Partial<Record<RouteKey, string>> = {
  home: "/og/home.jpg",
  story: "/og/story.jpg",
};

/** Absolute URL for a site path. */
export function absoluteUrl(path: string): string {
  return `${siteConfig.url}${path}`;
}

/** Absolute URL for an image, which may be on the CDN. */
function absoluteImageUrl(path: string): string {
  return new URL(cdnUrl(path), siteConfig.url).toString();
}

/** hreflang map for one route: every locale plus x-default (English). */
export function languageAlternates(route: RouteKey): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const { code, hreflang } of LANGUAGES) {
    languages[hreflang] = absoluteUrl(localizedPath(code, route));
  }
  languages["x-default"] = absoluteUrl(localizedPath(DEFAULT_LANGUAGE, route));
  return languages;
}

/** Metadata shared by every page of one locale (set in the root layout). */
export function buildLayoutMetadata(locale: LanguageCode, dict: Catalog): Metadata {
  return {
    metadataBase: new URL(siteConfig.url),
    title: { default: dict.meta.home.title, template: `%s · ${dict.meta.siteName}` },
    description: dict.meta.home.description,
    applicationName: dict.meta.siteName,
    formatDetection: { telephone: false, email: false, address: false },
    openGraph: {
      siteName: dict.meta.siteName,
      locale: languageByCode(locale).ogLocale,
      alternateLocale: LANGUAGES.filter((l) => l.code !== locale).map((l) => l.ogLocale),
      type: "website",
    },
  };
}

/** Full per-page metadata: title, description, canonical, hreflang, Open Graph and Twitter. */
export function buildPageMetadata(locale: LanguageCode, route: RouteKey, dict: Catalog): Metadata {
  const page = dict.meta[route];
  const url = absoluteUrl(localizedPath(locale, route));
  const image = cdnUrl(OG_IMAGE[route] ?? OG_IMAGE.home!);
  const isHome = route === "home";

  return {
    // The home title is complete on its own; other pages use the layout template.
    title: isHome ? { absolute: page.title } : page.title,
    description: page.description,
    robots:
      UNLISTED_ROUTES.includes(route) ||
      ((route === "vouchers" || route === "terms") && !vouchersOnSale())
        ? { index: false }
        : undefined,
    alternates: { canonical: url, languages: languageAlternates(route) },
    // Page-level openGraph replaces the layout's object (no deep merge), so repeat the shared fields.
    openGraph: {
      type: "website",
      siteName: dict.meta.siteName,
      locale: languageByCode(locale).ogLocale,
      alternateLocale: LANGUAGES.filter((l) => l.code !== locale).map((l) => l.ogLocale),
      title: isHome ? page.title : `${page.title} · ${dict.meta.siteName}`,
      description: page.description,
      url,
      images: [{ url: image, width: 1200, height: 630, alt: dict.meta.siteName }],
    },
    twitter: {
      card: "summary_large_image",
      title: isHome ? page.title : `${page.title} · ${dict.meta.siteName}`,
      description: page.description,
      images: [image],
    },
  };
}

/** Schema.org graph for the business and the website. */
export function organizationJsonLd(locale: LanguageCode, dict: Catalog) {
  const homeUrl = absoluteUrl(localizedPath(locale, "home"));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LodgingBusiness",
        "@id": `${siteConfig.url}/#business`,
        name: siteConfig.legalName,
        alternateName: siteConfig.name,
        url: siteConfig.url,
        logo: absoluteImageUrl("/brand/icon-512.png"),
        image: absoluteImageUrl("/og/home.jpg"),
        description: dict.meta.home.description,
        address: {
          "@type": "PostalAddress",
          addressLocality: siteConfig.address.locality,
          addressCountry: siteConfig.address.country,
        },
        areaServed: { "@type": "City", name: "Dubai" },
        ...(siteConfig.contact.isDemo ? {} : { email: siteConfig.contact.email }),
      },
      {
        "@type": "WebSite",
        "@id": `${siteConfig.url}/#website`,
        url: homeUrl,
        name: siteConfig.name,
        inLanguage: languageByCode(locale).hreflang,
        publisher: { "@id": `${siteConfig.url}/#business` },
      },
    ],
  };
}

/** FAQPage structured data. Only used where the same questions are visible on the page. */
export function faqJsonLd(items: ReadonlyArray<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}
