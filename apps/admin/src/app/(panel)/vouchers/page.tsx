import Link from "next/link";
import { redirect } from "next/navigation";

import { addStay, decideStay } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { Emails } from "@/app/Emails";
import { ExternalUses } from "@/app/ExternalUses";
import { when } from "@/lib/format";
import { strings } from "@/lib/strings";
import { PAGE_SIZE } from "@/server/panel";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import {
  balanceOf,
  dubaiDate,
  isUsable,
  textFor,
  usd,
  usedAmount,
  voucherState,
  type Stay,
} from "@dune-prime/core/domain/voucher";

const t = strings.vouchers;

/** Which list the form was used on, so the answer comes back to it. */
interface View {
  requests: boolean;
  q: string;
}

function ViewFields({ view }: { view: View }) {
  return (
    <>
      <input type="hidden" name="requests" value={view.requests ? "1" : ""} />
      <input type="hidden" name="q" value={view.q} />
    </>
  );
}

function StayFields({ id, view }: { id: string; view: View }) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <ViewFields view={view} />
      <label>
        {t.guestMessage}
        <textarea name="message" rows={2} maxLength={1000} />
      </label>
    </>
  );
}

function AmountField({ max }: { max: number }) {
  return (
    <label>
      {t.amount(usd(max))}
      <input name="amount" inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" required />
    </label>
  );
}

function StayRow({ stay, view, balance }: { stay: Stay; view: View; balance: number }) {
  return (
    <div className={stay.status === "requested" ? "stay waiting" : "stay"}>
      <p>
        {t.stay(stay.checkIn, stay.nights)} · <strong>{t.stayStates[stay.status]}</strong>
        {stay.amount ? ` · ${usd(stay.amount)}` : ""}
        {stay.note ? ` · ${stay.note}` : ""}
      </p>
      {stay.status === "requested" ? (
        <ActionForm action={decideStay} className="stack" keepInput>
          <AmountField max={balance} />
          <StayFields id={stay.id} view={view} />
          <div className="filters">
            <button type="submit" name="decision" value="confirmed">
              {t.confirm}
            </button>
            {/* Declining needs no amount. */}
            <button type="submit" name="decision" value="declined" className="quiet" formNoValidate>
              {t.decline}
            </button>
          </div>
        </ActionForm>
      ) : null}
      {stay.status === "confirmed" ? (
        <details>
          <summary>{t.cancel}</summary>
          <ActionForm action={decideStay} className="stack" keepInput>
            <StayFields id={stay.id} view={view} />
            <label className="check">
              <input name="notify" type="checkbox" defaultChecked />
              {t.notify}
            </label>
            <button type="submit" name="decision" value="cancelled" className="quiet">
              {t.cancel}
            </button>
          </ActionForm>
        </details>
      ) : null}
    </div>
  );
}

export default async function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<{ requests?: string; q?: string; page?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const openRequests = params.requests === "1";
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  // A parameter given twice arrives as a list.
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 40) : "";
  const view = { requests: openRequests, q };
  const { panel, token } = await requireAdmin();
  const data = await panel.listVouchers(token, { openRequests, serial: q, page });
  const counts = await panel.counts(token);
  if (!data.ok || !counts.ok) redirect(LOGIN_PATH);
  const notice = (["saved", "sent", "unsent"] as const).find((n) => n === params.notice);
  const today = dubaiDate(new Date());
  const href = (requests: boolean, next = 1) => {
    const search = new URLSearchParams({
      ...(requests ? { requests: "1" } : {}),
      ...(q ? { q } : {}),
      ...(next > 1 ? { page: String(next) } : {}),
    }).toString();
    return search ? `/vouchers?${search}` : "/vouchers";
  };

  return (
    <>
      <h1>{t.title}</h1>
      {notice ? (
        <p role="status" className={notice === "unsent" ? "error" : "done"}>
          {t.notices[notice]}
        </p>
      ) : null}
      <nav className="filters">
        <Link href={href(false)} aria-current={openRequests ? undefined : "page"}>
          {t.all}
        </Link>
        <Link href={href(true)} aria-current={openRequests ? "page" : undefined}>
          {t.openRequests}
          {counts.openRequests ? <span className="badge">{counts.openRequests}</span> : null}
        </Link>
      </nav>
      <form method="get" className="filters">
        {openRequests ? <input type="hidden" name="requests" value="1" /> : null}
        <label>
          {t.serial}
          <input name="q" defaultValue={q} maxLength={40} placeholder="DP-XXXX-XXXX-XXXX" />
        </label>
        <button type="submit">{t.search}</button>
        {q ? (
          <Link href={openRequests ? "/vouchers?requests=1" : "/vouchers"}>{t.clear}</Link>
        ) : null}
      </form>
      <p className="muted">
        {t.total(data.total)} · {t.contactNote}
      </p>
      {data.canEmail ? null : <p className="error">{strings.email.notConfigured}</p>}
      {data.canRefund ? null : <p className="muted">{strings.refund.notConfigured}</p>}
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
              <strong>{voucher.serial}</strong>
            </p>
            <p>
              {textFor(voucher.texts, "ko").name} · {usd(voucher.value)}
              {usedAmount(voucher.stays) ? ` · ${t.used} ${usd(usedAmount(voucher.stays))}` : ""}
              {voucher.externalAmount
                ? ` · ${strings.external.total} ${usd(voucher.externalAmount)}`
                : ""}
              {voucher.refunded ? ` · ${t.refunded} ${usd(voucher.refunded)}` : ""}
            </p>
            {voucher.policyRefundedAt ? (
              <p className="muted">{t.closed(voucher.policyRequestedOn ?? "")}</p>
            ) : null}
            <p>
              <strong>{t.balance(usd(balanceOf(voucher)))}</strong> · {t.validUntil}{" "}
              {voucher.validUntil}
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
            <ExternalUses uses={voucher.redemptions} />
            {voucher.externalAmount > 0 ? (
              <p className="error">{strings.external.noRefund}</p>
            ) : null}
            {/* Also for a refunded voucher: a refund can fail after it was recorded. */}
            {data.canRefund && !voucher.disputedAt ? (
              <p>
                <Link href={`/vouchers/${voucher.id}/refund`} prefetch={false}>
                  {voucher.refunded < voucher.value &&
                  !voucher.policyRefundedAt &&
                  !voucher.externalAmount
                    ? strings.refund.open
                    : strings.refund.check}
                </Link>
              </p>
            ) : null}
            {voucher.stays.map((stay) => (
              <StayRow key={stay.id} stay={stay} view={view} balance={balanceOf(voucher)} />
            ))}
            <Emails target="order" id={voucher.id} sent={data.emails} canEmail={data.canEmail} />
          </div>
          {isUsable(voucher) && balanceOf(voucher) > 0 ? (
            <ActionForm action={addStay} className="stack" keepInput>
              <ViewFields view={view} />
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
                <input name="nights" type="number" min={1} max={365} defaultValue={1} required />
              </label>
              <AmountField max={balanceOf(voucher)} />
              <label>
                {t.memo}
                <input name="note" maxLength={500} />
              </label>
              <label>
                {t.guestMessage}
                <textarea name="message" rows={2} maxLength={1000} />
              </label>
              <label className="check">
                <input name="notify" type="checkbox" defaultChecked />
                {t.notify}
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
