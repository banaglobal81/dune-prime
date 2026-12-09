import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import {
  reactivatePartner,
  rotatePartnerKey,
  suspendPartner,
  updatePartner,
} from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { when } from "@/lib/format";
import { strings } from "@/lib/strings";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { usd } from "@dune-prime/core/domain/voucher";

export default async function PartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { panel, token } = await requireAdmin();
  const result = await panel.getPartner(token, id);
  if (!result.ok) {
    if (result.error === "unauthorized") redirect(LOGIN_PATH);
    notFound();
  }
  const { partner, redemptions } = result;
  const t = strings.partners;
  const active = partner.status === "active";
  const status = active ? t.suspend : t.reactivate;

  return (
    <>
      <h1>{partner.name}</h1>
      <p>
        <Link href="/partners">{t.back}</Link>
      </p>
      <p>
        {t.status}:{" "}
        <strong className={active ? "done" : "error"}>{active ? t.active : t.suspended}</strong>
        {" · "}
        {t.keyHint}: …{partner.keyHint} {" · "}
        {t.keyIssued}: {when.format(new Date(partner.keyIssuedAt))} {" · "}
        {t.created}: {when.format(new Date(partner.createdAt))} {" · "}
        {t.lastUsed}: {partner.lastUsedAt ? when.format(new Date(partner.lastUsedAt)) : t.never}
        {partner.suspendedAt ? ` · ${t.suspendedAt}: ${when.format(new Date(partner.suspendedAt))}` : ""}
      </p>

      <h2>{t.details}</h2>
      <ActionForm action={updatePartner} className="card stack narrow">
        <input type="hidden" name="id" value={partner.id} />
        <label>
          {t.contactEmail}
          <input
            name="contactEmail"
            type="email"
            autoComplete="off"
            required
            maxLength={254}
            defaultValue={partner.contactEmail}
          />
        </label>
        <label>
          {t.note}
          <textarea name="note" rows={3} maxLength={500} defaultValue={partner.note} />
          <small>{t.noteHelp}</small>
        </label>
        <button type="submit">{t.saveDetails}</button>
      </ActionForm>

      <h2>{t.rotate.title}</h2>
      <ActionForm action={rotatePartnerKey} className="card stack narrow">
        <input type="hidden" name="id" value={partner.id} />
        <p>{t.rotate.warning}</p>
        <label className="check">
          <input name="confirmed" type="checkbox" required />
          {t.rotate.confirm}
        </label>
        <button type="submit">{t.rotate.submit}</button>
      </ActionForm>

      <h2>{status.title}</h2>
      <ActionForm
        action={active ? suspendPartner : reactivatePartner}
        className="card stack narrow"
      >
        <input type="hidden" name="id" value={partner.id} />
        <p>{status.warning}</p>
        <label className="check">
          <input name="confirmed" type="checkbox" required />
          {status.confirm}
        </label>
        <button type="submit" className={active ? undefined : "quiet"}>
          {status.submit}
        </button>
      </ActionForm>

      <h2>{t.redemptions.title}</h2>
      <p>
        <strong>{t.redemptions.total(redemptions.count, usd(redemptions.total))}</strong>
      </p>
      {redemptions.redemptions.length === 0 ? (
        <p>{t.redemptions.empty}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.redemptions.serial}</th>
                <th>{t.redemptions.amount}</th>
                <th>{t.redemptions.reference}</th>
                <th>{t.redemptions.approvedAt}</th>
              </tr>
            </thead>
            <tbody>
              {redemptions.redemptions.map((row) => (
                <tr key={row.id}>
                  <td>{row.serial}</td>
                  <td>{usd(row.amount)}</td>
                  <td>{row.reference}</td>
                  <td>{when.format(new Date(row.approvedAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {redemptions.count > redemptions.redemptions.length ? (
            <p className="muted">{t.redemptions.shown(redemptions.redemptions.length)}</p>
          ) : null}
        </div>
      )}
    </>
  );
}
