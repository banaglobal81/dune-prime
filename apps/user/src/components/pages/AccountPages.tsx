import type { ReactNode } from "react";

import { AccountDetails } from "@/components/account/AccountDetails";
import { AccountForm } from "@/components/account/AccountForm";
import styles from "@/components/account/Account.module.css";
import { PageShell } from "@/components/layout/PageShell";
import { Section } from "@/components/ui/Section";
import { getStrings } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";

type AccountRoute = "login" | "signup" | "account" | "forgot" | "reset" | "verify";

/** The account pages: static shells whose forms call `/api/auth/`. */
export function AccountPage({ locale, route }: { locale: LanguageCode; route: AccountRoute }) {
  const dict = getStrings(locale);
  const copy = dict.auth;
  const content: ReactNode =
    route === "account" ? (
      <AccountDetails locale={locale} copy={copy} />
    ) : (
      <AccountForm key={route} mode={route} locale={locale} copy={copy} />
    );

  return (
    <PageShell locale={locale} route={route} dict={dict}>
      <Section tone="dark" className={styles.page}>
        <div className={styles.wrap}>
          <h1 className={styles.title}>{copy[route].title}</h1>
          {route === "account" ? null : <p className={styles.lead}>{copy[route].lead}</p>}
          {content}
        </div>
      </Section>
    </PageShell>
  );
}
