"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import { Button } from "@/components/ui/Button";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import { fill, formatPrice, VOUCHER_API, type VoucherView } from "@/lib/vouchers";
import { StayCard } from "./StayCard";
import face from "./StayCard.module.css";
import styles from "./Vouchers.module.css";

type Copy = Catalog["vouchers"];

interface Mine {
  today: string;
  vouchers: VoucherView[];
}

const send = (url: string, body: object) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);

/** YYYY-MM-DD in Dubai, written like the other dates on the card. */
const dubaiDay = (at: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date(at));

/** The signed-in visitor's stay cards and date requests, shown on the account page. */
export function MyVouchers({
  locale,
  copy,
  onSale,
}: {
  locale: LanguageCode;
  copy: Copy;
  onSale: boolean;
}) {
  const [mine, setMine] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);
  /** After returning from payment: is the card there yet? */
  const [arrival, setArrival] = useState<"bought" | "processing" | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`${VOUCHER_API.mine}?locale=${locale}`).catch(() => null);
    const result = response?.ok ? ((await response.json().catch(() => null)) as Mine | null) : null;
    if (result) setMine(result);
    // Signed out: the account details send the visitor to the log-in page.
    else if (response?.status !== 401) setFailed(true);
    return result;
  }, [locale]);

  useEffect(() => {
    void (async () => {
      const order = new URLSearchParams(window.location.search).get("order");
      if (order) await send(VOUCHER_API.confirm, { orderId: order });
      const result = await load();
      if (!order || !result) return;
      setArrival(result.vouchers.some((v) => v.id === order) ? "bought" : "processing");
    })();
  }, [load]);

  const t = copy.mine;
  // Nothing to show to a visitor who has none while nothing is sold.
  if (!onSale && !arrival && !failed && !mine?.vouchers.length) return null;

  return (
    <section className={styles.mine} aria-labelledby="my-vouchers">
      <h2 id="my-vouchers" className={styles.name}>
        {t.title}
      </h2>
      {arrival ? (
        <p className={styles.note} role="status">
          {t[arrival]}
        </p>
      ) : null}
      {failed ? (
        <p className={formStyles.formError} role="alert">
          {copy.errors.failed}
        </p>
      ) : null}
      {mine && !mine.vouchers.length ? (
        <p className={styles.note}>
          {t.none} <Link href={localizedPath(locale, "vouchers")}>{t.browse}</Link>
        </p>
      ) : null}
      {mine?.vouchers.map((voucher) => (
        <VoucherCard
          key={voucher.id}
          voucher={voucher}
          today={mine.today}
          locale={locale}
          copy={copy}
          reload={load}
        />
      ))}
    </section>
  );
}

function VoucherCard({
  voucher,
  today,
  locale,
  copy,
  reload,
}: {
  voucher: VoucherView;
  today: string;
  locale: LanguageCode;
  copy: Copy;
  reload: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"sent" | "invalid" | "failed" | null>(null);
  const t = copy.mine;

  const request = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setMessage(null);
    const response = await send(VOUCHER_API.stays, {
      orderId: voucher.id,
      checkIn: data.get("checkIn"),
      nights: data.get("nights"),
      note: data.get("note"),
    });
    if (response?.ok) {
      form.reset();
      await reload();
      setMessage("sent");
    } else {
      setMessage(response?.status === 409 || response?.status === 400 ? "invalid" : "failed");
    }
    setBusy(false);
  };

  const withdraw = async (stayId: string) => {
    setBusy(true);
    setMessage(null);
    const response = await send(VOUCHER_API.withdraw, { orderId: voucher.id, stayId });
    if (!response?.ok) setMessage("failed");
    await reload();
    setBusy(false);
  };

  return (
    <article className={styles.entry} aria-labelledby={`card-${voucher.id}`}>
      <h3 id={`card-${voucher.id}`} className={styles.entryName}>
        {voucher.name}
      </h3>
      <StayCard value={voucher.value} label={copy.cardName} muted={voucher.state !== "active"}>
        <div className={face.balanceRow}>
          <div>
            <span className={face.label}>{t.balance}</span>
            <strong className={face.amount}>{formatPrice(locale, voucher.balance)}</strong>
          </div>
          <span className={face.state}>{t.states[voucher.state]}</span>
        </div>
        <div>
          <span className="visually-hidden">{t.cardNumber}: </span>
          <span className={face.serial}>{voucher.serial}</span>
        </div>
        <div className={face.facts}>
          <span>
            {copy.value}: {formatPrice(locale, voucher.value)}
          </span>
          <span>{fill(t.validUntil, { date: voucher.validUntil })}</span>
        </div>
      </StayCard>
      <details>
        <summary className={styles.label}>{copy.terms}</summary>
        <p className={styles.text}>{voucher.terms}</p>
      </details>
      {voucher.stays.length || voucher.redemptions.length || voucher.refunded ? (
        <>
          <h4 className={styles.label}>{t.history}</h4>
          <ul className={styles.stays}>
            {voucher.stays.map((stay) => (
              <li key={stay.id}>
                <div>
                  <span>{fill(t.stay, { date: stay.checkIn, count: stay.nights })}</span>
                  <span className={styles.status}>{t.stayStates[stay.status]}</span>
                </div>
                {stay.amount ? (
                  <span className={styles.amount}>
                    {fill(t.deducted, { amount: formatPrice(locale, stay.amount) })}
                  </span>
                ) : null}
                {stay.status === "requested" ? (
                  <button
                    type="button"
                    className={styles.textButton}
                    disabled={busy}
                    onClick={() => withdraw(stay.id)}
                  >
                    {t.withdraw}
                  </button>
                ) : null}
              </li>
            ))}
            {voucher.redemptions.map((use) => (
              <li key={use.id}>
                <div>
                  <span>{fill(t.partnerUse, { partner: use.partner })}</span>
                  <span className={styles.status}>{dubaiDay(use.approvedAt)}</span>
                </div>
                <span className={styles.amount}>
                  {fill(t.deducted, { amount: formatPrice(locale, use.amount) })}
                </span>
              </li>
            ))}
            {voucher.refunded ? (
              <li>
                <span>{fill(t.refunded, { amount: formatPrice(locale, voucher.refunded) })}</span>
              </li>
            ) : null}
          </ul>
        </>
      ) : null}
      {voucher.state === "active" ? (
        <form onSubmit={request} className={styles.request}>
          <h4 className={styles.label}>{t.request}</h4>
          <p className={styles.hint}>{t.requestHint}</p>
          <label>
            {t.checkIn}
            <input type="date" name="checkIn" min={today} max={voucher.validUntil} required />
          </label>
          <label>
            {t.nights}
            <input type="number" name="nights" min={1} max={365} defaultValue={1} required />
          </label>
          <label>
            {t.note}
            <textarea name="note" rows={2} maxLength={500} />
          </label>
          <Button type="submit" variant="outlineOnDark" disabled={busy}>
            {busy ? t.sending : t.send}
          </Button>
        </form>
      ) : null}
      <p className={message === "sent" ? styles.note : formStyles.formError} role="status">
        {message === "sent"
          ? t.sent
          : message === "invalid"
            ? t.invalid
            : message === "failed"
              ? copy.errors.failed
              : null}
      </p>
    </article>
  );
}
