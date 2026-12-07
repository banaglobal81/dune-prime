"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { siteConfig } from "@/config/site";
import { clearAnalyticsCookies, loadAnalytics } from "@/services/analytics";
import styles from "./CookieConsent.module.css";

type Choice = "granted" | "denied";

const STORAGE_KEY = "dp-cookie-consent";
const CHANGE_EVENT = "dp:cookie-consent";
const OPEN_EVENT = "dp:cookie-settings";

/** The saved choice. Storage can be blocked (private mode), so every access is guarded. */
const consentStore = {
  read(): Choice | null {
    try {
      const value = window.localStorage.getItem(STORAGE_KEY);
      return value === "granted" || value === "denied" ? value : null;
    } catch {
      return null;
    }
  },
  write(choice: Choice): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // Not saved: the banner simply asks again on the next page.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  },
  subscribe(onChange: () => void): () => void {
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  },
};

/** "unset" until the browser has been checked, so nothing flashes in the static HTML. */
function useConsent(): Choice | null | "unset" {
  return useSyncExternalStore(
    consentStore.subscribe,
    () => consentStore.read(),
    () => "unset",
  );
}

interface CookieConsentProps {
  copy: { label: string; body: string; accept: string; decline: string; more: string };
  privacyHref: string;
}

/**
 * Cookie banner. Only shown when GA4 is configured: without analytics the site sets no
 * optional cookies, so there is nothing to ask. GA4 loads only after "Accept".
 */
export function CookieConsent({ copy, privacyHref }: CookieConsentProps) {
  const { gaId } = siteConfig.analytics;
  const choice = useConsent();
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    if (choice === "granted") loadAnalytics(gaId);
  }, [choice, gaId]);

  useEffect(() => {
    const open = () => setReopened(true);
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);

  if (!gaId || choice === "unset" || (choice !== null && !reopened)) return null;

  const decide = (next: Choice) => {
    const withdrawn = choice === "granted" && next === "denied";
    consentStore.write(next);
    setReopened(false);
    if (withdrawn) {
      // GA4 is already running on this page; a reload is the only clean way to stop it.
      clearAnalyticsCookies();
      window.location.reload();
    }
  };

  return (
    <section className={styles.banner} aria-label={copy.label}>
      <p className={styles.text}>
        {copy.body}{" "}
        <Link href={privacyHref} className={styles.link}>
          {copy.more}
        </Link>
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={() => decide("denied")}>
          {copy.decline}
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          onClick={() => decide("granted")}
        >
          {copy.accept}
        </button>
      </div>
    </section>
  );
}

/** Footer link that reopens the banner. Hidden when analytics is not configured. */
export function CookieSettingsButton({ label, className }: { label: string; className?: string }) {
  if (!siteConfig.analytics.gaId) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
    >
      {label}
    </button>
  );
}
