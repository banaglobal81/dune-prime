import type { MetadataRoute } from "next";

import { siteConfig } from "@/config/site";
import { ROUTES, UNLISTED_ROUTES, localizedPath, type RouteKey } from "@/lib/i18n/routes";
import { LANGUAGES } from "@/lib/languages";
import { absoluteUrl, languageAlternates } from "@/lib/seo";
import { vouchersOnSale } from "@/lib/vouchers-on-sale";

export const dynamic = "force-static";

/** Every indexed page in every language, with hreflang alternates. */
export default function sitemap(): MetadataRoute.Sitemap {
  const routes = (Object.keys(ROUTES) as RouteKey[]).filter(
    (route) =>
      !UNLISTED_ROUTES.includes(route) &&
      (route !== "portfolio" || siteConfig.features.portfolio) &&
      ((route !== "vouchers" && route !== "terms") || vouchersOnSale()),
  );
  const lastModified = new Date();

  return routes.flatMap((route) =>
    LANGUAGES.map(({ code: locale }) => ({
      url: absoluteUrl(localizedPath(locale, route)),
      lastModified,
      changeFrequency: "monthly" as const,
      priority: route === "home" ? 1 : 0.7,
      alternates: { languages: languageAlternates(route) },
    })),
  );
}
