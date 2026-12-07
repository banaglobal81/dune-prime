import Link from "next/link";

import { localizedPath } from "@/lib/i18n/routes";
import { type LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import styles from "./AnnouncementBanner.module.css";

/** Notice bar above the header. Shown only when `features.banner` is on. */
export function AnnouncementBanner({ locale, dict }: { locale: LanguageCode; dict: Catalog }) {
  return (
    <div className={styles.banner} role="region" aria-label={dict.banner.text}>
      <span>{dict.banner.text}</span>{" "}
      <Link href={localizedPath(locale, "home", "contact")} className={styles.link}>
        {dict.banner.link}
      </Link>
    </div>
  );
}
