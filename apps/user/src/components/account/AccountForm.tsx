"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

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

type Mode = "login" | "signup" | "forgot" | "reset" | "verify";
type Field = "name" | "email" | "password" | "consent";
type Failure =
  | "credentials"
  | "wrongPassword"
  | "googleFailed"
  | "googleUnfinished"
  | "expired"
  | "spam"
  | "rateLimited"
  | "failed";

/** The fields each form shows. */
const FIELDS: Record<Mode, readonly Field[]> = {
  login: ["email", "password"],
  signup: ["name", "email", "password", "consent"],
  forgot: ["email"],
  reset: ["password"],
  verify: ["password"],
};

const FAILURES: Record<number, Failure> = {
  401: "credentials",
  403: "spam",
  410: "expired",
  429: "rateLimited",
};

/** The account forms. The server checks everything again. */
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
  const [sent, setSent] = useState(false);
  const sentRef = useRef<HTMLParagraphElement>(null);
  const token = useRef("");
  const signup = mode === "signup";
  const has = (field: Field) => FIELDS[mode].includes(field);
  const newPassword = signup || mode === "reset";
  const page = copy[mode];
  const siteKey = signup || mode === "forgot" ? siteConfig.inquiry.turnstileSiteKey : "";

  // An emailed link carries its token after "#". It is taken out of the address bar at once, so
  // it does not stay in the history or reach analytics.
  useEffect(() => {
    const take = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get("token");
      if (!found) return;
      token.current = found;
      setFailure(null);
      // The current state is kept: Next.js needs it for Back and Forward.
      window.history.replaceState(window.history.state, "", window.location.pathname);
    };
    take();
    // A second link opened in the same tab changes only the part after "#".
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);
  // A Google sign-in that failed comes back here with the reason in the address.
  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get("error");
    if (mode !== "login" || !reason) return;
    // After the effect, so React does not render twice in the same pass.
    const timer = setTimeout(() =>
      setFailure(reason === "unfinished" ? "googleUnfinished" : "googleFailed"),
    );
    return () => clearTimeout(timer);
  }, [mode]);
  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "");
    const email = value("email").trim();
    const password = value("password");

    const wrong: Field[] = [];
    if (has("name") && !value("name").trim()) wrong.push("name");
    if (has("email") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) wrong.push("email");
    if (has("password") && (newPassword ? password.length < PASSWORD_MIN_LENGTH : !password)) {
      wrong.push("password");
    }
    if (has("consent") && data.get("consent") !== "on") wrong.push("consent");
    setInvalid(wrong);
    setFailure(null);
    if (wrong.length) {
      form.querySelector<HTMLElement>(`[name="${wrong[0]}"]`)?.focus();
      return;
    }
    if ((mode === "reset" || mode === "verify") && !token.current) {
      setFailure("expired");
      return;
    }

    setSending(true);
    const turnstileToken = value(TURNSTILE_FIELD) || undefined;
    const body = {
      login: { email, password, locale },
      signup: { name: value("name"), email, password, consent: true, locale, turnstileToken },
      forgot: { email, locale, turnstileToken },
      reset: { token: token.current, password },
      verify: { token: token.current, password },
    }[mode];
    const response = await fetch(ACCOUNT_API[mode], {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);

    // 202: an email is on its way (the answer is the same whether or not an account exists).
    if (response?.status === 202) {
      setSent(true);
      return;
    }
    if (response?.ok) {
      // A full page load, so the header reads the new cookie.
      window.location.assign(localizedPath(locale, "account"));
      return;
    }
    if (response?.status === 400) {
      const result = (await response.json().catch(() => null)) as { fields?: Field[] } | null;
      const fields = result?.fields?.filter(has) ?? [];
      setInvalid(fields);
      if (!fields.length) setFailure("failed");
    } else if (mode === "verify" && response?.status === 401) {
      setFailure("wrongPassword");
    } else {
      setFailure(FAILURES[response?.status ?? 0] ?? "failed");
    }
    setSending(false);
    // A Turnstile token is single-use.
    setTurnstileReset((n) => n + 1);
  };

  if (sent) {
    return (
      <p ref={sentRef} className={styles.sent} role="status" tabIndex={-1}>
        {mode === "forgot" ? copy.forgot.sent : copy.signup.sent}
      </p>
    );
  }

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
        {has("name") ? (
          <div className={formStyles.field}>
            <label htmlFor="acc-name">{copy.fields.name}</label>
            <input {...fieldProps("name")} autoComplete="name" maxLength={120} required />
            {error("name")}
          </div>
        ) : null}
        {has("email") ? (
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
        ) : null}
        {has("password") ? (
          <div className={formStyles.field}>
            <label htmlFor="acc-password">{copy.fields.password}</label>
            <input
              {...fieldProps("password")}
              type="password"
              autoComplete={newPassword ? "new-password" : "current-password"}
              maxLength={200}
              required
            />
            {newPassword ? <span className={styles.hint}>{copy.fields.passwordHint}</span> : null}
            {error("password")}
          </div>
        ) : null}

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

      {mode === "login" || mode === "verify" ? (
        <p className={styles.other}>
          <Link href={localizedPath(locale, "forgot")}>{copy.login.forgotLink}</Link>
        </p>
      ) : null}
      <p className={styles.other}>
        {signup ? (
          <>
            {copy.signup.haveAccount}{" "}
            <Link href={localizedPath(locale, "login")}>{copy.signup.loginLink}</Link>
          </>
        ) : mode === "login" ? (
          <>
            {copy.login.noAccount}{" "}
            <Link href={localizedPath(locale, "signup")}>{copy.login.signupLink}</Link>
          </>
        ) : (
          <Link href={localizedPath(locale, mode === "reset" ? "forgot" : "login")}>
            {mode === "reset" ? copy.reset.again : copy.forgot.back}
          </Link>
        )}
      </p>
    </>
  );
}
