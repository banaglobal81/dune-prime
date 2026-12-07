"use client";

import { useEffect, useState, type FormEvent } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import { Button } from "@/components/ui/Button";
import { useReloadOnReturn } from "@/hooks/useReloadOnReturn";
import { ACCOUNT_API } from "@/lib/account";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import styles from "./Account.module.css";

/** The consent step of a first Google sign-in; the account is created only after it. */
export function GoogleSignUp({ locale, copy }: { locale: LanguageCode; copy: Catalog["auth"] }) {
  useReloadOnReturn();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [missingConsent, setMissingConsent] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const response = await fetch(ACCOUNT_API.googlePending).catch(() => null);
      const result = response?.ok
        ? ((await response.json().catch(() => null)) as { email: string } | null)
        : null;
      if (!active) return;
      // Nothing waiting (expired, or opened directly): start from the sign-in page.
      if (result) setEmail(result.email);
      else window.location.replace(localizedPath(locale, "login"));
    })();
    return () => {
      active = false;
    };
  }, [locale]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const consent = new FormData(event.currentTarget).get("consent") === "on";
    setMissingConsent(!consent);
    setFailed(false);
    if (!consent) return;
    setSending(true);
    const response = await fetch(ACCOUNT_API.googleComplete, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ consent }),
    }).catch(() => null);
    if (response?.ok) {
      window.location.assign(localizedPath(locale, "account"));
      return;
    }
    if (response?.status === 401) {
      window.location.assign(localizedPath(locale, "login"));
      return;
    }
    setFailed(true);
    setSending(false);
  };

  if (!email) return <p className={styles.sent}>{copy.account.loading}</p>;
  return (
    <form method="post" className={styles.form} onSubmit={onSubmit} noValidate>
      <dl className={styles.details}>
        <dt>{copy.fields.email}</dt>
        <dd>{email}</dd>
      </dl>
      <div>
        <label className={formStyles.consent} htmlFor="google-consent">
          <input
            id="google-consent"
            name="consent"
            type="checkbox"
            required
            onChange={() => setMissingConsent(false)}
          />
          <span>{copy.signup.consent}</span>
        </label>
        <a className={formStyles.privacyLink} href={localizedPath(locale, "privacy")}>
          {copy.privacyLink}
        </a>
        {missingConsent ? <span className={formStyles.error}>{copy.errors.consent}</span> : null}
      </div>
      <div>
        <Button
          type="submit"
          variant="outlineOnDark"
          className={formStyles.submit}
          disabled={sending}
        >
          {sending ? copy.google.submitting : copy.google.submit}
        </Button>
        <p className={formStyles.formError} role="alert">
          {failed ? copy.errors.failed : null}
        </p>
      </div>
    </form>
  );
}
