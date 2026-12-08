import Link from "next/link";
import { redirect } from "next/navigation";

import { updateInquiry } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { Emails } from "@/app/Emails";
import { when } from "@/lib/format";
import { PAGE_SIZE } from "@/server/panel";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { INQUIRY_STATUSES } from "@dune-prime/core/domain/inquiry";
import { strings } from "@/lib/strings";

const STATUSES = INQUIRY_STATUSES;

export default async function InquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const params = await searchParams;
  const status = STATUSES.find((s) => s === params.status);
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const { panel, token } = await requireAdmin();
  const data = await panel.listInquiries(token, { status, page });
  if (!data.ok) redirect(LOGIN_PATH);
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
            <Emails target="inquiry" id={inquiry.id} sent={data.emails} canEmail={data.canEmail} />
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
        {page * PAGE_SIZE < data.total ? (
          <Link href={href({ status, page: page + 1 })}>{t.next}</Link>
        ) : null}
      </p>
    </>
  );
}
