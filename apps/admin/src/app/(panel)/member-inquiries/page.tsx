import Link from "next/link";
import { redirect } from "next/navigation";

import type { MemberInquiry } from "@dune-prime/core/domain/member-inquiry";
import { balanceOf, dubaiDate, usd, voucherState } from "@dune-prime/core/domain/voucher";

import { answerMemberInquiry } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { when } from "@/lib/format";
import { strings } from "@/lib/strings";
import { PAGE_SIZE } from "@/server/panel";
import { LOGIN_PATH, requireAdmin } from "@/server/session";

const t = strings.memberInquiries;

function AnswerForm({
  inquiry,
  waiting,
  page,
}: {
  inquiry: MemberInquiry;
  waiting: boolean;
  page: number;
}) {
  return (
    <ActionForm action={answerMemberInquiry} className="stack" keepInput>
      <input type="hidden" name="id" value={inquiry.id} />
      <input type="hidden" name="previous" value={inquiry.answeredAt ?? ""} />
      <input type="hidden" name="waiting" value={waiting ? "1" : ""} />
      <input type="hidden" name="page" value={page} />
      <label>
        {t.answer}
        <textarea name="answer" rows={4} required maxLength={5000} defaultValue={inquiry.answer} />
      </label>
      <div>
        <button type="submit">{inquiry.answer ? t.edit : t.submit}</button>
      </div>
    </ActionForm>
  );
}

export default async function MemberInquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ waiting?: string; page?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const waiting = params.waiting === "1";
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const { panel, token } = await requireAdmin();
  const data = await panel.listMemberInquiries(token, { waiting, page });
  if (!data.ok) redirect(LOGIN_PATH);
  const today = dubaiDate(new Date());
  const href = (next: number) => {
    const search = new URLSearchParams({
      ...(waiting ? { waiting: "1" } : {}),
      ...(next > 1 ? { page: String(next) } : {}),
    }).toString();
    return search ? `/member-inquiries?${search}` : "/member-inquiries";
  };

  return (
    <>
      <h1>{t.title}</h1>
      {params.saved ? (
        <p role="status" className="done">
          {t.saved}
        </p>
      ) : null}
      <nav className="filters">
        <Link href="/member-inquiries" aria-current={waiting ? undefined : "page"}>
          {t.all}
        </Link>
        <Link href="/member-inquiries?waiting=1" aria-current={waiting ? "page" : undefined}>
          {t.waiting}
        </Link>
      </nav>
      <p className="muted">
        {strings.inquiries.total(data.total)} · {t.note}
      </p>
      {data.canRefund ? null : <p className="muted">{strings.refund.notConfigured}</p>}
      {data.inquiries.length === 0 ? <p>{t.empty}</p> : null}
      {data.inquiries.map((inquiry) => {
        const { card } = inquiry;
        const sentOn = dubaiDate(new Date(inquiry.createdAt));
        return (
          <article key={inquiry.id} className="card stack">
            <h2>
              {inquiry.member.name} <small>{inquiry.answeredAt ? t.answered : t.waiting}</small>
            </h2>
            <p>{inquiry.member.email}</p>
            <p className="muted">
              {t.sent} {when.format(new Date(inquiry.createdAt))}
            </p>
            {card ? (
              <>
                <p>
                  {t.card}{" "}
                  <Link href={`/vouchers?q=${encodeURIComponent(card.serial ?? "")}`}>
                    {card.serial}
                  </Link>{" "}
                  · <strong>{strings.vouchers.states[voucherState(card, today)]}</strong> ·{" "}
                  {usd(card.value)} · {strings.vouchers.balance(usd(balanceOf(card)))}
                </p>
                {card.externalAmount > 0 ? (
                  <p className="error">{strings.external.noRefund}</p>
                ) : null}
                {data.canRefund && !card.disputedAt ? (
                  <p>
                    <Link href={`/vouchers/${card.id}/refund?requested=${sentOn}`} prefetch={false}>
                      {card.externalAmount > 0 ? strings.refund.check : t.refund(sentOn)}
                    </Link>
                  </p>
                ) : null}
              </>
            ) : null}
            <p className="message">{inquiry.message}</p>
            {inquiry.answeredAt ? (
              <>
                <p className="muted">
                  {t.answered} {when.format(new Date(inquiry.answeredAt))} · {inquiry.answeredBy}
                </p>
                <p className="message">{inquiry.answer}</p>
                <details>
                  <summary>{t.edit}</summary>
                  <AnswerForm
                    key={inquiry.answeredAt ?? ""}
                    inquiry={inquiry}
                    waiting={waiting}
                    page={page}
                  />
                </details>
              </>
            ) : (
              <AnswerForm
                key={inquiry.answeredAt ?? ""}
                inquiry={inquiry}
                waiting={waiting}
                page={page}
              />
            )}
          </article>
        );
      })}
      <p className="pager">
        {page > 1 ? <Link href={href(page - 1)}>{strings.inquiries.previous}</Link> : null}
        {page * PAGE_SIZE < data.total ? (
          <Link href={href(page + 1)}>{strings.inquiries.next}</Link>
        ) : null}
      </p>
    </>
  );
}
