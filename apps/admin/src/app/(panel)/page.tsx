import Link from "next/link";

import { updateInquiry } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { load } from "@/lib/api";
import { strings } from "@/lib/strings";
import type { Inquiry, InquiryStatus } from "@/lib/types";

const when = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Dubai",
});
const STATUSES = Object.keys(strings.statuses) as InquiryStatus[];

export default async function InquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const params = await searchParams;
  const status = STATUSES.find((s) => s === params.status);
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const query = new URLSearchParams({ page: String(page), ...(status ? { status } : {}) });
  const data = await load<{ inquiries: Inquiry[]; total: number; pageSize: number }>(
    `/admin/inquiries?${query}`,
  );
  const t = strings.inquiries;
  const href = (next: { status?: string; page?: number }) => {
    const search = new URLSearchParams({
      ...(next.status ? { status: next.status } : {}),
      ...(next.page && next.page > 1 ? { page: String(next.page) } : {}),
    }).toString();
    return search ? `/?${search}` : "/";
  };

  return (
    <>
      <h1>{t.title}</h1>
      <nav className="filters">
        <Link href="/" aria-current={status ? undefined : "page"}>
          {t.all}
        </Link>
        {STATUSES.map((s) => (
          <Link key={s} href={href({ status: s })} aria-current={s === status ? "page" : undefined}>
            {strings.statuses[s]}
          </Link>
        ))}
      </nav>
      <p className="muted">{t.total(data.total)}</p>
      {data.inquiries.length === 0 ? <p>{t.empty}</p> : null}
      {data.inquiries.map((inquiry) => (
        <article key={inquiry.id} className="card">
          <div>
            <h2>
              {inquiry.name} <small>{strings.types[inquiry.type]}</small>
            </h2>
            <p className="muted">
              {t.received} {when.format(new Date(inquiry.receivedAt))} · {inquiry.locale}
            </p>
            <p>
              <a href={`mailto:${encodeURIComponent(inquiry.email)}`}>{inquiry.email}</a>
              {inquiry.phone ? ` · ${inquiry.phone}` : ""}
            </p>
            {inquiry.message ? <p className="message">{inquiry.message}</p> : null}
          </div>
          <ActionForm action={updateInquiry} className="stack">
            <input type="hidden" name="id" value={inquiry.id} />
            <label>
              {t.status}
              {/* The keys reset a field when someone else's change arrives. */}
              <select key={inquiry.status} name="status" defaultValue={inquiry.status}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {strings.statuses[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.owner}
              <input
                key={inquiry.owner.name}
                name="owner"
                defaultValue={inquiry.owner.name}
                required
                maxLength={120}
              />
            </label>
            <button type="submit">{strings.save}</button>
          </ActionForm>
        </article>
      ))}
      <p className="pager">
        {page > 1 ? <Link href={href({ status, page: page - 1 })}>{t.previous}</Link> : null}
        {page * data.pageSize < data.total ? (
          <Link href={href({ status, page: page + 1 })}>{t.next}</Link>
        ) : null}
      </p>
    </>
  );
}
