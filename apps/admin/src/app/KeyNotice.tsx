"use client";

import { useState } from "react";

import { strings } from "@/lib/strings";

/** Where partners send their requests. */
export const PARTNER_API_BASE = "https://dunepr.com/api/partner/v1/";

/** A partner key, shown once. It lives only in this component's props: no address, no storage. */
export function KeyNotice({ secret }: { secret: string }) {
  const t = strings.partners.key;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false); // the field is selected for copying by hand
    }
  };
  return (
    <div className="keybox stack" role="alert">
      <strong>{t.title}</strong>
      <p className="error">{t.warning}</p>
      <input
        readOnly
        value={secret}
        aria-label={t.title}
        autoComplete="off"
        spellCheck={false}
        onFocus={(event) => event.currentTarget.select()}
      />
      <button type="button" onClick={copy}>
        {copied ? t.copied : t.copy}
      </button>
      <p>
        {t.apiBase}: <code>{PARTNER_API_BASE}</code>
      </p>
      <p>{t.send}</p>
    </div>
  );
}
