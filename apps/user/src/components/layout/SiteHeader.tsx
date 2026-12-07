import Link from "next/link";

import { cdnUrl } from "@/lib/cdn";
import { ButtonLink } from "@/components/ui/Button";
import { localizedPath, type RouteKey } from "@/lib/i18n/routes";
import { type LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import { vouchersOnSale } from "@/lib/vouchers-on-sale";
import { AccountLink, type AccountLinks } from "./AccountLink";
import { HeaderFrame } from "./HeaderFrame";
import { LanguageMenu } from "./LanguageMenu";
import { MobileMenu } from "./MobileMenu";
import styles from "./SiteHeader.module.css";

export interface NavItem {
  href: string;
  label: string;
  current?: boolean;
}

interface SiteHeaderProps {
  locale: LanguageCode;
  route: RouteKey;
  dict: Catalog;
}

/** Sections of the home page and the Story page, in reading order. */
function navItems(locale: LanguageCode, route: RouteKey, dict: Catalog): NavItem[] {
  const home = (hash: string) => localizedPath(locale, "home", hash);
  return [
    { href: home("how"), label: dict.nav.operating },
    { href: home("units"), label: dict.nav.homes },
    ...(vouchersOnSale()
      ? [
          {
            href: localizedPath(locale, "vouchers"),
            label: dict.nav.vouchers,
            current: route === "vouchers",
          },
        ]
      : []),
    { href: home("faq"), label: dict.nav.faq },
    { href: localizedPath(locale, "story"), label: dict.nav.story, current: route === "story" },
  ];
}

export function SiteHeader({ locale, route, dict }: SiteHeaderProps) {
  const items = navItems(locale, route, dict);
  const cta: NavItem = { href: localizedPath(locale, "home", "contact"), label: dict.nav.inquiry };
  const account: AccountLinks = {
    login: { href: localizedPath(locale, "login"), label: dict.nav.login },
    account: { href: localizedPath(locale, "account"), label: dict.nav.account },
  };

  return (
    <HeaderFrame className={styles.header}>
      <div className={styles.bar}>
        <Link
          href={localizedPath(locale, "home")}
          className={styles.logo}
          aria-label={dict.nav.homeLink}
        >
          {/* Plain <img>: tiny vector files that need no optimisation. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.mark}
            src={cdnUrl("/brand/logo-mark.svg")}
            alt=""
            width={43}
            height={38}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.wordmark}
            src={cdnUrl("/brand/logo-wordmark.svg")}
            alt=""
            width={131}
            height={29}
          />
        </Link>

        <nav className={styles.nav} aria-label={dict.nav.menu}>
          <ul>
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={styles.navLink}
                  aria-current={item.current ? "page" : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.end}>
          <LanguageMenu
            locale={locale}
            route={route}
            label={dict.nav.language}
            soonLabel={dict.nav.languageSoon}
          />
          <AccountLink links={account} className={`${styles.navLink} ${styles.account}`} />
          <ButtonLink href={cta.href} className={styles.cta}>
            {cta.label}
          </ButtonLink>
          <MobileMenu label={dict.nav.menu} items={items} cta={cta} account={account} />
        </div>
      </div>
    </HeaderFrame>
  );
}
