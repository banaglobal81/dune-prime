import Link from "next/link";
import { redirect } from "next/navigation";

import { addStay, decideStay } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { strings } from "@/lib/strings";
import { PAGE_SIZE } from "@/server/panel";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import {
  dubaiDate,
  isUsable,
  remainingNights,
  textFor,
  voucherState,
  type Stay,
} from "@dune-prime/core/domain/voucher";

const when = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Dubai",
});
const aed = (fils: number) => `AED ${(fils / 100).toLocaleString("en-US")}`;
const t = strings.vouchers;

function Decision({ stay, to, label }: { stay: Stay; to: string; label: string }) {
  return (
    <ActionForm action={decideStay}>
      <input type="hidden" name="id" value={stay.id} />
      <input type="hidden" name="decision" value={to} />
      <button type="submit" className={to === "confirmed" ? undefined : "quiet"}>
        {label}
      </button>
    </ActionForm>
  );
}

export default async function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<{ requests?: string; page?: string }>;
}) {
  const params = await searchParams;
  const openRequests = params.requests === "1";
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const { panel, token } = await requireAdmin();
  const data = await panel.listVouchers(token, { openRequests, page });
  if (!data.ok) redirect(LOGIN_PATH);
  const today = dubaiDate(new Date());
  const href = (requests: boolean, next = 1) => {
    const search = new URLSearchParams({
      ...(requests ? { requests: "1" } : {}),
      ...(next > 1 ? { page: String(next) } : {}),
    }).toString();
    return search ? `/vouchers?${search}` : "/vouchers";
  };

  return (
    <>
      <h1>{t.title}</h1>
      <nav className="filters">
        <Link href={href(false)} aria-current={openRequests ? undefined : "page"}>
          {t.all}
        </Link>
        <Link href={href(true)} aria-current={openRequests ? "page" : undefined}>
          {t.openRequests}
        </Link>
      </nav>
      <p className="muted">
        {t.total(data.total)} · {t.contactNote}
      </p>
      {data.vouchers.length === 0 ? <p>{t.empty}</p> : null}
      {data.vouchers.map((voucher) => (
        <article key={voucher.id} className="card">
          <div>
            <h2>
              {voucher.buyer.name} <small>{t.states[voucherState(voucher, today)]}</small>
            </h2>
            <p>
              <a href={`mailto:${encodeURIComponent(voucher.buyer.email)}`}>
                {voucher.buyer.email}
              </a>
            </p>
            <p>
              {textFor(voucher.texts, "ko").name} · {aed(voucher.price)}
              {voucher.refunded ? ` · ${t.refunded} ${aed(voucher.refunded)}` : ""}
            </p>
            <p>
              <strong>{t.remaining(remainingNights(voucher), voucher.nights)}</strong> ·{" "}
              {t.validUntil} {voucher.validUntil}
            </p>
            <p className="muted">
              {t.paid} {when.format(new Date(voucher.paidAt!))} ·{" "}
              <a
                href={`https://dashboard.stripe.com/payments/${voucher.paymentIntentId}`}
                target="_blank"
                rel="noreferrer"
              >
                {t.payment}
              </a>
            </p>
            {voucher.refunded > 0 && voucher.refunded < voucher.price ? (
              <p className="error">{t.partialRefund}</p>
            ) : null}
            {voucher.stays.map((stay) => (
              <div key={stay.id} className="filters">
                <span>
                  {t.stay(stay.checkIn, stay.nights)} · <strong>{t.stayStates[stay.status]}</strong>
                  {stay.note ? ` · ${stay.note}` : ""}
                </span>
                {stay.status === "requested" ? (
                  <>
                    <Decision stay={stay} to="confirmed" label={t.confirm} />
                    <Decision stay={stay} to="declined" label={t.decline} />
                  </>
                ) : null}
                {stay.status === "confirmed" ? (
                  <Decision stay={stay} to="cancelled" label={t.cancel} />
                ) : null}
              </div>
            ))}
          </div>
          {isUsable(voucher) && remainingNights(voucher) > 0 ? (
            <ActionForm action={addStay} className="stack">
              <input type="hidden" name="orderId" value={voucher.id} />
              <strong>{t.addStay}</strong>
              {voucherState(voucher, today) === "expired" ? (
                <p className="error">{t.expiredOverride}</p>
              ) : null}
              <label>
                {t.checkIn}
                <input name="checkIn" type="date" required />
              </label>
              <label>
                {t.nights}
                <input
                  name="nights"
                  type="number"
                  min={1}
                  max={remainingNights(voucher)}
                  defaultValue={1}
                  required
                />
              </label>
              <label>
                {t.memo}
                <input name="note" maxLength={500} />
              </label>
              <button type="submit">{t.add}</button>
            </ActionForm>
          ) : null}
        </article>
      ))}
      <p className="pager">
        {page > 1 ? (
          <Link href={href(openRequests, page - 1)}>{strings.inquiries.previous}</Link>
        ) : null}
        {page * PAGE_SIZE < data.total ? (
          <Link href={href(openRequests, page + 1)}>{strings.inquiries.next}</Link>
        ) : null}
      </p>
    </>
  );
}
