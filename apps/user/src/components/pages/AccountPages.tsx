import { FREE_CANCEL_DAYS } from "@dune-prime/core/domain/booking";
import type { ReactNode } from "react";

import { AccountDetails } from "@/components/account/AccountDetails";
import { AccountForm } from "@/components/account/AccountForm";
import styles from "@/components/account/Account.module.css";
import { GoogleButton } from "@/components/account/GoogleButton";
import { GoogleSignUp } from "@/components/account/GoogleSignUp";
import { MemberInquiries } from "@/components/account/MemberInquiries";
import { PageShell } from "@/components/layout/PageShell";
import { MyBookings } from "@/components/stay/MyBookings";
import { Section } from "@/components/ui/Section";
import { MyVouchers } from "@/components/vouchers/MyVouchers";
import { getStrings } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import { vouchersOnSale } from "@/lib/vouchers-on-sale";

type AccountRoute = "login" | "signup" | "account" | "forgot" | "reset" | "verify" | "google";

/** The account pages: static shells whose forms call `/api/auth/`. */
export function AccountPage({ locale, route }: { locale: LanguageCode; route: AccountRoute }) {
  const dict = getStrings(locale);
  const copy = dict.auth;
  // Read at build time: the button appears once the server has Google credentials.
  const google = Boolean(process.env.GOOGLE_CLIENT_ID) && (route === "login" || route === "signup");
  const content: ReactNode =
    route === "account" ? (
      <>
        <AccountDetails locale={locale} copy={copy} />
        <MyBookings
          locale={locale}
          copy={dict.stay}
          onSale={vouchersOnSale()}
          cancelDays={FREE_CANCEL_DAYS}
        />
        <MyVouchers locale={locale} copy={dict.vouchers} onSale={vouchersOnSale()} />
        <MemberInquiries locale={locale} copy={dict.memberInquiries} />
      </>
    ) : route === "google" ? (
      <GoogleSignUp locale={locale} copy={copy} />
    ) : (
      <>
        {google ? (
          <GoogleButton locale={locale} label={copy.google.button} divider={copy.google.or} />
        ) : null}
        <AccountForm key={route} mode={route} locale={locale} copy={copy} />
      </>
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
