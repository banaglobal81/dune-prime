"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";

import { useDismiss } from "@/hooks/useDismiss";
import { localeCookie } from "@/lib/i18n/locale";
import { localizedPath, type RouteKey } from "@/lib/i18n/routes";
import { LANGUAGES, languageByCode, type LanguageCode } from "@/lib/languages";
import { Flag } from "./Flag";
import styles from "./LanguageMenu.module.css";

interface LanguageMenuProps {
  locale: LanguageCode;
  route: RouteKey;
  /** Accessible name of the control and "coming soon" text, in the page language. */
  label: string;
  soonLabel: string;
}

/** Index the arrow, Home and End keys move to; null for any other key. */
function menuIndex(key: string, length: number, current: number): number | null {
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  if (key === "ArrowDown") return (current + 1) % length;
  if (key === "ArrowUp") return (current - 1 + length) % length;
  return null;
}

/**
 * Language picker: a flag-and-code button that opens a list of languages (menu pattern:
 * arrows, Home/End, Escape, outside click). The choice is remembered in a cookie. A language
 * without a ready catalog is listed but cannot be chosen. The entries are links that stay in
 * the static HTML while closed, so every language version remains crawlable.
 */
export function LanguageMenu({ locale, route, label, soonLabel }: LanguageMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = languageByCode(locale);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, rootRef, triggerRef);

  const items = (): HTMLElement[] =>
    Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  // Keyboard users tabbing past the menu close it.
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const list = items();
    const target = menuIndex(
      event.key,
      list.length,
      list.indexOf(document.activeElement as HTMLElement),
    );
    if (!open || target === null) return;
    event.preventDefault();
    list[target]?.focus();
  };

  return (
    <nav
      ref={rootRef}
      className={styles.root}
      aria-label={label}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    >
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${label}: ${selected.nativeName}`}
        onClick={() => setOpen((value) => !value)}
      >
        <Flag code={selected.code} className={styles.flag} />
        <span className={styles.code}>{selected.code}</span>
        <svg className={styles.chevron} viewBox="0 0 10 6" width="10" height="6" aria-hidden="true">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      </button>

      <div id={listId} className={styles.list} role="menu" aria-label={label} hidden={!open}>
        {LANGUAGES.map((language) => (
          <a
            key={language.code}
            role="menuitemradio"
            aria-checked={language.code === locale}
            aria-disabled={language.available ? undefined : true}
            href={language.available ? localizedPath(language.code, route) : undefined}
            hrefLang={language.hreflang}
            lang={language.hreflang}
            title={language.available ? undefined : soonLabel}
            className={styles.option}
            onClick={() => {
              if (language.available) document.cookie = localeCookie(language.code);
            }}
          >
            <Flag code={language.code} className={styles.flag} />
            <span className={styles.name}>{language.nativeName}</span>
            <span className={styles.optionCode}>{language.code}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}
