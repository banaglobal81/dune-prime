import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@/styles/globals.css";

import type { ReactNode } from "react";

import { JsonLd } from "@/components/seo/JsonLd";
import { autoSelectLanguage } from "@/lib/i18n/auto-select";
import { LOCALE_COOKIE } from "@/lib/i18n/locale";
import { FIRST_TOUCH_KEY } from "@/services/inquiry/attribution";
import { DEFAULT_LANGUAGE, LANGUAGES, languageByCode, type LanguageCode } from "@/lib/languages";
import { getStrings } from "@/lib/i18n/server";
import { organizationJsonLd } from "@/lib/seo";

const AUTO_SELECT_SCRIPT = `(${autoSelectLanguage})(${[
  LANGUAGES.filter((l) => l.available).map((l) => l.code),
  DEFAULT_LANGUAGE,
  LOCALE_COOKIE,
  FIRST_TOUCH_KEY,
]
  .map((value) => JSON.stringify(value))
  .join(",")})`;

/** <html> and <body> for one locale. Used by each locale's root layout. */
export function RootDocument({ locale, children }: { locale: LanguageCode; children: ReactNode }) {
  const dict = getStrings(locale);
  return (
    <html lang={languageByCode(locale).hreflang}>
      <body>
        {locale === DEFAULT_LANGUAGE ? (
          <script dangerouslySetInnerHTML={{ __html: AUTO_SELECT_SCRIPT }} />
        ) : null}
        {children}
        <JsonLd data={organizationJsonLd(locale, dict)} />
      </body>
    </html>
  );
}
