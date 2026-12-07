"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import { TURNSTILE_FIELD, TurnstileWidget } from "@/components/inquiry/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { useReloadOnReturn } from "@/hooks/useReloadOnReturn";
import { siteConfig } from "@/config/site";
import { ACCOUNT_API, PASSWORD_MIN_LENGTH } from "@/lib/account";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import styles from "./Account.module.css";

type Mode = "login" | "signup";
type Field = "name" | "email" | "password" | "consent";
type Failure = "credentials" | "emailTaken" | "spam" | "rateLimited" | "failed";

const FAILURES: Record<number, Failure> = {
  401: "credentials",
  403: "spam",
  409: "emailTaken",
  429: "rateLimited",
};

/** The sign-in and sign-up forms. The server checks everything again. */
export function AccountForm({
  mode,
  locale,
  copy,
}: {
  mode: Mode;
  locale: LanguageCode;
  copy: Catalog["auth"];
}) {
  useReloadOnReturn();
  const [sending, setSending] = useState(false);
  const [invalid, setInvalid] = useState<Field[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const signup = mode === "signup";
  const page = copy[mode];
  const siteKey = signup ? siteConfig.inquiry.turnstileSiteKey : "";

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "");
    const email = value("email").trim();
    const password = value("password");

    const wrong: Field[] = [];
    if (signup && !value("name").trim()) wrong.push("name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) wrong.push("email");
    if (signup ? password.length < PASSWORD_MIN_LENGTH : !password) wrong.push("password");
    if (signup && data.get("consent") !== "on") wrong.push("consent");
    setInvalid(wrong);
    setFailure(null);
    if (wrong.length) {
      form.querySelector<HTMLElement>(`[name="${wrong[0]}"]`)?.focus();
      return;
    }

    setSending(true);
    const body = signup
      ? {
          name: value("name"),
          email,
          password,
          consent: true,
          turnstileToken: value(TURNSTILE_FIELD) || undefined,
        }
      : { email, password };
    const response = await fetch(ACCOUNT_API[mode], {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);

    if (response?.ok) {
      // A full page load, so the header reads the new cookie.
      window.location.assign(localizedPath(locale, "account"));
      return;
    }
    if (response?.status === 400) {
      const result = (await response.json().catch(() => null)) as { fields?: Field[] } | null;
      setInvalid(result?.fields ?? []);
      if (!result?.fields?.length) setFailure("failed");
    } else {
      setFailure(FAILURES[response?.status ?? 0] ?? "failed");
    }
    setSending(false);
    // A Turnstile token is single-use.
    setTurnstileReset((n) => n + 1);
  };

  const clear = (field: Field) => setInvalid((list) => list.filter((item) => item !== field));
  const fieldProps = (field: Field) => ({
    id: `acc-${field}`,
    name: field,
    onInput: () => clear(field),
    "aria-invalid": invalid.includes(field) ? true : undefined,
    "aria-describedby": invalid.includes(field) ? `acc-${field}-error` : undefined,
  });
  const error = (field: Field) =>
    invalid.includes(field) ? (
      <span id={`acc-${field}-error`} className={formStyles.error}>
        {copy.errors[field]}
      </span>
    ) : null;

  return (
    <>
      {/* "post": without JavaScript a password must never end up in the address bar. */}
      <form method="post" className={styles.form} onSubmit={onSubmit} noValidate>
        {signup ? (
          <div className={formStyles.field}>
            <label htmlFor="acc-name">{copy.fields.name}</label>
            <input {...fieldProps("name")} autoComplete="name" maxLength={120} required />
            {error("name")}
          </div>
        ) : null}
        <div className={formStyles.field}>
          <label htmlFor="acc-email">{copy.fields.email}</label>
          <input
            {...fieldProps("email")}
            type="email"
            autoComplete={signup ? "email" : "username"}
            maxLength={200}
            required
          />
          {error("email")}
        </div>
        <div className={formStyles.field}>
          <label htmlFor="acc-password">{copy.fields.password}</label>
          <input
            {...fieldProps("password")}
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            maxLength={200}
            required
          />
          {signup ? <span className={styles.hint}>{copy.fields.passwordHint}</span> : null}
          {error("password")}
        </div>

        {signup ? (
          <div>
            <label className={formStyles.consent} htmlFor="acc-consent">
              <input {...fieldProps("consent")} type="checkbox" required />
              <span>{copy.signup.consent}</span>
            </label>
            <a className={formStyles.privacyLink} href={localizedPath(locale, "privacy")}>
              {copy.privacyLink}
            </a>
            {error("consent")}
          </div>
        ) : null}

        {siteKey ? (
          <TurnstileWidget siteKey={siteKey} locale={locale} resetSignal={turnstileReset} />
        ) : null}

        <div>
          <Button
            type="submit"
            variant="outlineOnDark"
            className={formStyles.submit}
            disabled={sending}
          >
            {sending ? page.submitting : page.submit}
          </Button>
          <p className={formStyles.formError} role="alert">
            {failure ? copy.errors[failure] : null}
          </p>
        </div>
      </form>

      <p className={styles.other}>
        {signup ? copy.signup.haveAccount : copy.login.noAccount}{" "}
        <Link href={localizedPath(locale, signup ? "login" : "signup")}>
          {signup ? copy.signup.loginLink : copy.login.signupLink}
        </Link>
      </p>
    </>
  );
}
