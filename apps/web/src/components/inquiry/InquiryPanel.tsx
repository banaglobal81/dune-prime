"use client";

import { useId, useState } from "react";

import type { DialingOption } from "@/content/dialing-codes";
import type { LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import { ChatSlot } from "./ChatSlot";
import { InquiryForm } from "./InquiryForm";
import styles from "./InquiryPanel.module.css";

type Tab = "form" | "chat";

interface InquiryPanelProps {
  locale: LanguageCode;
  copy: Catalog["inquiry"];
  dialingOptions: DialingOption[];
  chatEnabled: boolean;
}

/** Inquiry form, with an optional "Chat with us" tab (features.chat). */
export function InquiryPanel({ locale, copy, dialingOptions, chatEnabled }: InquiryPanelProps) {
  const [tab, setTab] = useState<Tab>("form");
  const baseId = useId();

  const form = <InquiryForm locale={locale} copy={copy} dialingOptions={dialingOptions} />;
  if (!chatEnabled) return form;

  const tabs: Tab[] = ["form", "chat"];
  return (
    <div>
      <div className={styles.tabs} role="tablist">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`${baseId}-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`${baseId}-panel-${t}`}
            className={styles.tab}
            onClick={() => setTab(t)}
          >
            {copy.tabs[t]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel-form`}
        aria-labelledby={`${baseId}-tab-form`}
        hidden={tab !== "form"}
      >
        {form}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel-chat`}
        aria-labelledby={`${baseId}-tab-chat`}
        hidden={tab !== "chat"}
      >
        <ChatSlot intro={copy.chatIntro} />
      </div>
    </div>
  );
}
