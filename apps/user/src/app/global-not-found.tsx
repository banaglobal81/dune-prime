import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@/styles/globals.css";

import type { Metadata } from "next";

import { cdnUrl } from "@/lib/cdn";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { en } from "@/lib/i18n/en";
import { localizedPath } from "@/lib/i18n/routes";
import { DEFAULT_LANGUAGE, LANGUAGES } from "@/lib/languages";
import styles from "./global-not-found.module.css";

export const metadata: Metadata = {
  title: `${en.meta.notFound.title} · ${en.meta.siteName}`,
};

const OTHERS = LANGUAGES.filter((language) => language.code !== DEFAULT_LANGUAGE);

/** Shared 404 for every language (each has its own root layout). Multilingual on purpose. */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body>
        <main className={styles.page}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cdnUrl("/brand/logo-mark.svg")}
            alt="Dune Prime Holiday Homes"
            width={54}
            height={48}
          />
          <p className={styles.code}>404</p>
          <h1 className={styles.title}>{en.meta.notFound.title}</h1>
          <p className={styles.body}>{en.meta.notFound.body}</p>
          {OTHERS.map(({ code, hreflang }) => (
            <p key={code} className={styles.body} lang={hreflang}>
              {CATALOGS[code].meta.notFound.body}
            </p>
          ))}
          <p className={styles.links}>
            <a href={localizedPath(DEFAULT_LANGUAGE, "home")}>{en.meta.notFound.back}</a>
            {OTHERS.map(({ code, hreflang }) => (
              <a key={code} href={localizedPath(code, "home")} lang={hreflang}>
                {CATALOGS[code].meta.notFound.back}
              </a>
            ))}
          </p>
        </main>
      </body>
    </html>
  );
}
