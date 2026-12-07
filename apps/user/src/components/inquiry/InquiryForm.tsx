"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { siteConfig } from "@/config/site";
import { DEFAULT_DIALING_REGION, OTHER_REGION, type DialingOption } from "@/content/dialing-codes";
import { localizedPath } from "@/lib/i18n/routes";
import { type LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import { trackEvent } from "@/services/analytics";
import { rememberFirstTouch } from "@/services/inquiry/attribution";
import { createInquiryService } from "@/services/inquiry/InquiryService";
import {
  INQUIRER_TYPES,
  type InquirerType,
  type InquiryField,
  type InquiryFieldErrors,
  type InquiryInput,
} from "@/services/inquiry/types";
import styles from "./InquiryForm.module.css";
import { TURNSTILE_FIELD, TurnstileWidget } from "./TurnstileWidget";

type Status = "idle" | "sending" | "sent" | "failed";

interface InquiryFormProps {
  locale: LanguageCode;
  copy: Catalog["inquiry"];
  /** Country codes with names in the page language (built on the server). */
  dialingOptions: DialingOption[];
}

const FIELD_ORDER: InquiryField[] = ["name", "email", "phone", "consent"];

/** Name of the hidden bot-trap input (see the honeypot below). */
const HONEYPOT_FIELD = "inq_ref";

export function InquiryForm({ locale, copy, dialingOptions }: InquiryFormProps) {
  const service = useMemo(() => createInquiryService(), []);
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<InquiryFieldErrors>({});
  const consentAt = useRef<string | null>(null);
  const thanksRef = useRef<HTMLParagraphElement>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [phoneRegion, setPhoneRegion] = useState<string>(DEFAULT_DIALING_REGION[locale]);
  const phoneCode = dialingOptions.find((option) => option.region === phoneRegion)?.code ?? "+";
  const { turnstileSiteKey } = siteConfig.inquiry;
  const t = copy.form;

  useEffect(() => rememberFirstTouch(), []);
  useEffect(() => {
    if (status === "sent") thanksRef.current?.focus();
  }, [status]);

  const readInput = (form: HTMLFormElement): InquiryInput => {
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "");
    const type = value("type");
    return {
      name: value("name"),
      email: value("email"),
      type: (INQUIRER_TYPES as readonly string[]).includes(type) ? (type as InquirerType) : "other",
      phoneRegion: value("phoneRegion"),
      phoneNumber: value("phone"),
      message: value("message"),
      consent: data.get("consent") === "on",
      honeypot: value(HONEYPOT_FIELD),
      turnstileToken: value(TURNSTILE_FIELD),
    };
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const input = readInput(form);

    setStatus("sending");
    const result = await service.submit(input, {
      locale,
      consentAt: consentAt.current ?? new Date().toISOString(),
    });

    if (result.ok) {
      trackEvent({ name: "generate_lead", params: { inquirer_type: input.type, locale } });
      setErrors({});
      setStatus("sent");
      return;
    }
    if (result.reason === "invalid") {
      setErrors(result.errors);
      setStatus("idle");
      const first = FIELD_ORDER.find((field) => result.errors[field]);
      if (first) form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setStatus("failed");
    // A Turnstile token is single-use: get a fresh one before the visitor retries.
    setTurnstileReset((n) => n + 1);
  };

  const clearError = (field: InquiryField) => {
    if (!errors[field]) return;
    setErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  if (status === "sent") {
    return (
      <p ref={thanksRef} className={styles.thanks} role="status" tabIndex={-1}>
        <span className={styles.thanksTitle}>{copy.thanks.title}</span>{" "}
        <span className={styles.thanksBody}>{copy.thanks.body}</span>
      </p>
    );
  }

  const errorId = (field: InquiryField) => `inq-${field}-error`;
  const fieldProps = (field: InquiryField) => ({
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? errorId(field) : undefined,
  });

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <div className={styles.field}>
        <label htmlFor="inq-name">{t.name}</label>
        <input
          id="inq-name"
          name="name"
          autoComplete="name"
          required
          maxLength={120}
          onInput={() => clearError("name")}
          {...fieldProps("name")}
        />
        {errors.name ? (
          <span id={errorId("name")} className={styles.error}>
            {t.errors.name}
          </span>
        ) : null}
      </div>

      <div className={styles.field}>
        <label htmlFor="inq-email">{t.email}</label>
        <input
          id="inq-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          maxLength={200}
          onInput={() => clearError("email")}
          {...fieldProps("email")}
        />
        {errors.email ? (
          <span id={errorId("email")} className={styles.error}>
            {t.errors.email}
          </span>
        ) : null}
      </div>

      <div className={styles.field}>
        <label htmlFor="inq-type">{t.type}</label>
        <select id="inq-type" name="type" defaultValue="investor">
          {INQUIRER_TYPES.map((type) => (
            <option key={type} value={type}>
              {t.types[type]}
            </option>
          ))}
        </select>
      </div>

      <div className={styles.field}>
        <label htmlFor="inq-phone">{t.phone}</label>
        <div className={styles.phone}>
          {/* Native select for accessibility; the visible face shows only the code. */}
          <span className={styles.phoneCode}>
            <span aria-hidden="true">{phoneCode}</span>
            <select
              name="phoneRegion"
              aria-label={t.phoneCode}
              value={phoneRegion}
              onChange={(event) => {
                setPhoneRegion(event.currentTarget.value);
                clearError("phone");
              }}
            >
              {dialingOptions.map((option) => (
                <option key={option.region} value={option.region}>
                  {option.label}
                </option>
              ))}
              <option value={OTHER_REGION}>{t.phoneOther}</option>
            </select>
          </span>
          <input
            id="inq-phone"
            name="phone"
            type="tel"
            autoComplete={phoneRegion === OTHER_REGION ? "tel" : "tel-national"}
            inputMode="tel"
            maxLength={30}
            placeholder={
              phoneRegion === OTHER_REGION ? t.phoneOtherPlaceholder : t.phonePlaceholder
            }
            onInput={() => clearError("phone")}
            {...fieldProps("phone")}
          />
        </div>
        {errors.phone ? (
          <span id={errorId("phone")} className={styles.error}>
            {t.errors.phone}
          </span>
        ) : null}
      </div>

      <div className={`${styles.field} ${styles.full}`}>
        <label htmlFor="inq-message">{t.message}</label>
        <textarea
          id="inq-message"
          name="message"
          placeholder={t.messagePlaceholder}
          maxLength={4000}
        />
      </div>

      {/*
        Honeypot: hidden from people and assistive tech; bots tend to fill it. Used only while
        Turnstile is off. A hidden field can also be filled by browser autofill, and the
        inquiry is then dropped without the visitor knowing, so with Turnstile on (the API
        checks every inquiry) it is left out. The name is one autofill does not recognise.
      */}
      {turnstileSiteKey ? null : (
        <div className={styles.honeypot} aria-hidden="true">
          <label htmlFor="inq-ref">Reference code</label>
          <input
            id="inq-ref"
            name={HONEYPOT_FIELD}
            tabIndex={-1}
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            data-bwignore
            data-form-type="other"
          />
        </div>
      )}

      <div className={styles.full}>
        <label className={styles.consent} htmlFor="inq-consent">
          <input
            id="inq-consent"
            name="consent"
            type="checkbox"
            required
            onChange={(event) => {
              consentAt.current = event.currentTarget.checked ? new Date().toISOString() : null;
              clearError("consent");
            }}
            {...fieldProps("consent")}
          />
          <span>{t.consent}</span>
        </label>
        <a className={styles.privacyLink} href={localizedPath(locale, "privacy")}>
          {t.privacyLink}
        </a>
        {errors.consent ? (
          <span id={errorId("consent")} className={styles.error}>
            {t.errors.consent}
          </span>
        ) : null}
      </div>

      {turnstileSiteKey ? (
        <div className={styles.full}>
          <TurnstileWidget
            siteKey={turnstileSiteKey}
            locale={locale}
            resetSignal={turnstileReset}
          />
        </div>
      ) : null}

      <div className={styles.full}>
        <Button
          type="submit"
          variant="outlineOnDark"
          className={styles.submit}
          disabled={status === "sending"}
        >
          {status === "sending" ? t.submitting : t.submit}
        </Button>
        <p className={styles.formError} role="alert">
          {status === "failed" ? t.errors.failed : null}
        </p>
      </div>
    </form>
  );
}
