import Link from "next/link";
import { redirect } from "next/navigation";

import { createPartner } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { when } from "@/lib/format";
import { strings } from "@/lib/strings";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { usd } from "@dune-prime/core/domain/voucher";

export default async function PartnersPage() {
  const { panel, token } = await requireAdmin();
  const result = await panel.listPartners(token);
  if (!result.ok) redirect(LOGIN_PATH);
  const t = strings.partners;
  // The approved totals come with each partner's page; the list shows the counts and amounts.
  const totals = await Promise.all(
    result.partners.map(async (partner) => {
      const shown = await panel.getPartner(token, partner.id);
      return shown.ok ? shown.redemptions : null;
    }),
  );

  return (
    <>
      <h1>{t.title}</h1>
      <p className="muted">{t.intro}</p>
      {result.partners.length === 0 ? <p>{t.empty}</p> : null}
      {result.partners.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.name}</th>
                <th>{t.contactEmail}</th>
                <th>{t.status}</th>
                <th>{t.keyHint}</th>
                <th>{t.created}</th>
                <th>{t.lastUsed}</th>
                <th>{t.approved}</th>
              </tr>
            </thead>
            <tbody>
              {result.partners.map((partner, index) => {
                const total = totals[index];
                return (
                  <tr key={partner.id}>
                    <td>
                      <Link href={`/partners/${partner.id}`}>{partner.name}</Link>
                    </td>
                    <td>{partner.contactEmail}</td>
                    <td className={partner.status === "active" ? "done" : "error"}>
                      {partner.status === "active" ? t.active : t.suspended}
                    </td>
                    <td>…{partner.keyHint}</td>
                    <td>{when.format(new Date(partner.createdAt))}</td>
                    <td>
                      {partner.lastUsedAt ? when.format(new Date(partner.lastUsedAt)) : t.never}
                    </td>
                    <td>{total ? `${t.approvedCount(total.count)} · ${usd(total.total)}` : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <h2>{t.add}</h2>
      <ActionForm action={createPartner} className="card stack narrow">
        <label>
          {t.name}
          <input name="name" required maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9 ._\-]*" />
          <small>{t.nameHelp}</small>
        </label>
        <label>
          {t.contactEmail}
          <input name="contactEmail" type="email" autoComplete="off" required maxLength={254} />
        </label>
        <label>
          {t.note}
          <textarea name="note" rows={3} maxLength={500} />
          <small>{t.noteHelp}</small>
        </label>
        <button type="submit">{t.add}</button>
      </ActionForm>
    </>
  );
}
