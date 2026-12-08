import Link from "next/link";

import { cdnUrl } from "@/lib/cdn";
import { siteConfig } from "@/config/site";
import { localizedPath } from "@/lib/i18n/routes";
import { type LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import { vouchersOnSale } from "@/lib/vouchers-on-sale";
import { ContactValue } from "./ContactLinks";
import { CookieSettingsButton } from "./CookieConsent";
import styles from "./SiteFooter.module.css";

export function SiteFooter({ locale, dict }: { locale: LanguageCode; dict: Catalog }) {
  const home = (hash?: string) => localizedPath(locale, "home", hash);
  const year = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={styles.grid}>
        <div>
          <Link href={home()} className={styles.logo} aria-label={dict.nav.homeLink}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cdnUrl("/brand/logo-full-ivory.svg")} alt="" width={170} height={144} />
          </Link>
          <p className={styles.about}>{dict.footer.about}</p>
        </div>

        <nav aria-label={dict.footer.explore}>
          <h2 className={styles.heading}>{dict.footer.explore}</h2>
          <ul className={styles.list}>
            <li>
              <Link href={home("about")}>{dict.nav.about}</Link>
            </li>
            <li>
              <Link href={localizedPath(locale, "story")}>{dict.nav.story}</Link>
            </li>
            <li>
              <Link href={home("units")}>{dict.nav.homes}</Link>
            </li>
            {vouchersOnSale() ? (
              <li>
                <Link href={localizedPath(locale, "vouchers")}>{dict.nav.vouchers}</Link>
              </li>
            ) : null}
          </ul>
        </nav>

        <nav aria-label={dict.footer.company}>
          <h2 className={styles.heading}>{dict.footer.company}</h2>
          <ul className={styles.list}>
            <li>
              <Link href={home("how")}>{dict.nav.operating}</Link>
            </li>
            <li>
              <Link href={home("partners")}>{dict.nav.partners}</Link>
            </li>
            <li>
              <Link href={home("faq")}>{dict.nav.faq}</Link>
            </li>
            <li>
              <Link href={home("contact")}>{dict.nav.inquiry}</Link>
            </li>
          </ul>
        </nav>

        <div>
          <h2 className={styles.heading}>{dict.footer.contact}</h2>
          <address className={styles.list}>
            <span>{dict.footer.location}</span>
            <ContactValue channel="email" location="footer" />
            <ContactValue channel="whatsapp" location="footer" />
            <Link href={home("contact")}>{dict.nav.inquiry}</Link>
            <span>{dict.footer.licence}</span>
          </address>
        </div>
      </div>

      <div className={styles.legal}>
        <p>{dict.footer.disclaimer}</p>
        <p>{dict.footer.credits}</p>
        <p>
          © {year} {siteConfig.legalName} · {dict.footer.licensedBy} · {dict.footer.rights}
        </p>
        <p className={styles.policies}>
          <Link href={localizedPath(locale, "privacy")}>{dict.footer.privacy}</Link>
          {vouchersOnSale() ? (
            <Link href={localizedPath(locale, "terms")}>{dict.footer.terms}</Link>
          ) : null}
          <CookieSettingsButton label={dict.footer.cookieSettings} className={styles.textButton} />
        </p>
      </div>
    </footer>
  );
}
