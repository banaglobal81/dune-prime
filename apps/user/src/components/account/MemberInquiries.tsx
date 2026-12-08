"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import { Button } from "@/components/ui/Button";
import styles from "@/components/vouchers/Vouchers.module.css";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import {
  MEMBER_INQUIRY_API,
  MEMBER_MESSAGE_MAX,
  type MemberInquiryList,
} from "@/lib/member-inquiries";
import { fill } from "@/lib/vouchers";

/** The signed-in visitor's one-to-one inquiries and the team's answers, on the account page. */
export function MemberInquiries({
  locale,
  copy,
}: {
  locale: LanguageCode;
  copy: Catalog["memberInquiries"];
}) {
  const [list, setList] = useState<MemberInquiryList | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"sent" | "rateLimited" | "failed" | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`${MEMBER_INQUIRY_API}?locale=${locale}`).catch(() => null);
    const result = response?.ok
      ? ((await response.json().catch(() => null)) as MemberInquiryList | null)
      : null;
    if (result) setList(result);
    // Signed out: the account details send the visitor to the log-in page.
    else if (response?.status !== 401) setLoadFailed(true);
  }, [locale]);

  useEffect(() => {
    void (async () => load())();
  }, [load]);

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Without the card list a refund request could go out without its card.
    if (!list) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus(null);
    const response = await fetch(MEMBER_INQUIRY_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: data.get("orderId") || undefined,
        message: data.get("message"),
      }),
    }).catch(() => null);
    if (response?.status === 401) {
      window.location.assign(localizedPath(locale, "login"));
      return;
    }
    if (response?.ok) {
      form.reset();
      await load();
      setStatus("sent");
    } else {
      setStatus(response?.status === 429 ? "rateLimited" : "failed");
    }
    setBusy(false);
  };

  return (
    <section className={styles.mine} aria-labelledby="member-inquiries">
      <h2 id="member-inquiries" className={styles.name}>
        {copy.title}
      </h2>
      <form onSubmit={send} className={styles.request}>
        <p className={styles.hint}>{copy.hint}</p>
        {list?.cards.length ? (
          <label>
            {copy.card}
            <select name="orderId" defaultValue="">
              <option value="">{copy.noCard}</option>
              {list.cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.serial} · {card.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          {copy.message}
          <textarea name="message" rows={4} maxLength={MEMBER_MESSAGE_MAX} required />
        </label>
        <Button type="submit" variant="outlineOnDark" disabled={busy || !list}>
          {busy ? copy.sending : copy.send}
        </Button>
      </form>
      {list ? null : (
        <p className={loadFailed ? formStyles.formError : styles.note} role="status">
          {loadFailed ? copy.loadFailed : copy.loading}
        </p>
      )}
      <p className={status === "sent" ? styles.note : formStyles.formError} role="status">
        {status ? copy[status] : null}
      </p>
      {list?.inquiries.length ? (
        <>
          <h3 className={styles.label}>{copy.history}</h3>
          <ul className={styles.inquiries}>
            {list.inquiries.map((inquiry) => (
              <li key={inquiry.id}>
                <p className={styles.status}>
                  {fill(copy.sentOn, { date: inquiry.sentOn })}
                  {inquiry.cardSerial ? ` · ${inquiry.cardSerial}` : ""}
                  {" · "}
                  <strong>{inquiry.answer ? copy.answered : copy.waiting}</strong>
                </p>
                <p className={styles.text}>{inquiry.message}</p>
                {inquiry.answer ? (
                  <div className={styles.answer}>
                    <p className={styles.status}>{copy.answer}</p>
                    <p className={styles.text}>{inquiry.answer}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
