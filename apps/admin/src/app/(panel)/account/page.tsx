import { changePassword } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { requireAdmin } from "@/server/session";
import { strings } from "@/lib/strings";

export default async function AccountPage() {
  const { user } = await requireAdmin();
  const t = strings.account;
  return (
    <>
      <h1>{t.title}</h1>
      <p>
        {user.name} · {user.email}
      </p>
      <ActionForm action={changePassword} className="card stack narrow">
        <label>
          {t.current}
          <input name="current" type="password" autoComplete="current-password" required />
        </label>
        <label>
          {t.next}
          <input name="next" type="password" autoComplete="new-password" minLength={10} required />
        </label>
        <button type="submit">{t.submit}</button>
      </ActionForm>
    </>
  );
}
