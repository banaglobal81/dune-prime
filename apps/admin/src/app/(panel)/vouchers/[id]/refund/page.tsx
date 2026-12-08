import Link from "next/link";
import { redirect } from "next/navigation";

import { correctRefund, refundOrder } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { strings } from "@/lib/strings";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { moneySchema, usd } from "@dune-prime/core/domain/voucher";

const t = strings.refund;

/** Two steps: the amount (kept in the address), then an explicit confirmation. */
export default async function RefundPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ amount?: string; done?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { panel, token } = await requireAdmin();
  const data = await panel.refundState(token, id);
  if (!data.ok && data.error === "unauthorized") redirect(LOGIN_PATH);

  const heading = (
    <>
      <h1>{t.title}</h1>
      <p>
        <Link href="/vouchers">{t.back}</Link>
      </p>
      {query.done ? (
        <p role="status" className="done">
          {query.done === "corrected" ? t.corrected : query.done === "late" ? t.doneLate : t.done}
        </p>
      ) : null}
    </>
  );
  if (!data.ok) {
    const errors: Partial<Record<string, string>> = t.errors;
    return (
      <>
        {heading}
        <p className="error">{errors[data.error] ?? strings.failed}</p>
      </>
    );
  }

  const { voucher, refunded, used, left, attempt } = data;
  const typed = moneySchema.safeParse(query.amount);
  const amount = typed.success && typed.data <= left ? typed.data : null;
  const openStays = voucher.stays.some((stay) => stay.status === "requested");

  return (
    <>
      {heading}
      <p>
        {voucher.buyer.name} · {voucher.buyer.email}
      </p>
      <p>
        {t.price} {usd(voucher.value)} · {t.used} {usd(used)} · {t.refunded} {usd(refunded)} ·{" "}
        <strong>
          {t.left} {usd(left)}
        </strong>
      </p>
      {voucher.refunded > refunded ? (
        <div className="card stack">
          <p className="error">{t.mismatch(usd(voucher.refunded), usd(refunded))}</p>
          <ActionForm action={correctRefund} className="stack narrow">
            <input type="hidden" name="id" value={voucher.id} />
            <input type="hidden" name="expected" value={refunded} />
            <input type="hidden" name="recorded" value={voucher.refunded} />
            <label className="check">
              <input name="confirmed" type="checkbox" required />
              {t.correctConfirm}
            </label>
            <button type="submit">{t.correct(usd(refunded))}</button>
          </ActionForm>
        </div>
      ) : null}
      {left === 0 ? (
        <p>{t.nothingLeft}</p>
      ) : amount === null ? (
        <form method="get" className="stack narrow">
          {query.amount === undefined ? null : <p className="error">{t.badAmount}</p>}
          <label>
            {t.amount}
            <input
              name="amount"
              inputMode="decimal"
              pattern="\d{1,7}(\.\d{1,2})?"
              defaultValue={(left / 100).toFixed(2)}
              required
            />
          </label>
          <button type="submit">{t.next}</button>
        </form>
      ) : (
        <div className="card stack">
          <h2>{t.confirmTitle(usd(amount), voucher.buyer.name)}</h2>
          <p>{refunded + amount === voucher.value ? t.full : t.partial}</p>
          {openStays ? <p className="error">{t.openStays}</p> : null}
          <p className="muted">{t.noEmail}</p>
          <ActionForm action={refundOrder} className="stack narrow">
            <input type="hidden" name="id" value={voucher.id} />
            <input type="hidden" name="amount" value={(amount / 100).toFixed(2)} />
            <input type="hidden" name="expected" value={refunded} />
            <input type="hidden" name="attempt" value={attempt} />
            <label className="check">
              <input name="confirmed" type="checkbox" required />
              {t.irreversible}
            </label>
            <button type="submit">{t.execute(usd(amount))}</button>
          </ActionForm>
          <p>
            <Link href={`/vouchers/${voucher.id}/refund`}>{t.cancel}</Link>
          </p>
        </div>
      )}
    </>
  );
}
