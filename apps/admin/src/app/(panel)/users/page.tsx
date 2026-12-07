import { redirect } from "next/navigation";

import { createUser, updateUser } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { strings } from "@/lib/strings";

export default async function UsersPage() {
  const { panel, token, user: me } = await requireAdmin();
  const result = await panel.listUsers(token);
  if (!result.ok) redirect(LOGIN_PATH);
  const { users } = result;
  const t = strings.users;

  return (
    <>
      <h1>{t.title}</h1>
      {users.map((user) => (
        <article key={user.id} className="card">
          <div>
            <h2>
              {user.name} {user.id === me.id ? <small>{t.me}</small> : null}
              {user.disabledAt ? <small>{t.disabled}</small> : null}
            </h2>
            <p>{user.email}</p>
          </div>
          {user.id === me.id ? null : (
            <div className="stack">
              <ActionForm action={updateUser} className="stack">
                <input type="hidden" name="id" value={user.id} />
                <label>
                  {t.newPassword}
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    required
                  />
                </label>
                <button type="submit">{t.reset}</button>
              </ActionForm>
              <ActionForm action={updateUser}>
                <input type="hidden" name="id" value={user.id} />
                <input type="hidden" name="disabled" value={user.disabledAt ? "false" : "true"} />
                <button type="submit" className="quiet">
                  {user.disabledAt ? t.enable : t.disable}
                </button>
              </ActionForm>
            </div>
          )}
        </article>
      ))}

      <h2>{t.add}</h2>
      <ActionForm action={createUser} className="card stack narrow">
        <label>
          {t.name}
          <input name="name" required maxLength={120} />
        </label>
        <label>
          {strings.login.email}
          <input name="email" type="email" autoComplete="off" required />
        </label>
        <label>
          {t.initialPassword}
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
          />
        </label>
        <button type="submit">{t.add}</button>
      </ActionForm>
    </>
  );
}
