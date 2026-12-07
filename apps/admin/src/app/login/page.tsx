import { login } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { strings } from "@/lib/strings";

export default function LoginPage() {
  const t = strings.login;
  return (
    <main className="login">
      <h1>{strings.appName}</h1>
      <ActionForm action={login} className="card stack">
        <label>
          {t.email}
          <input name="email" type="email" autoComplete="username" required autoFocus />
        </label>
        <label>
          {t.password}
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button type="submit">{t.submit}</button>
      </ActionForm>
    </main>
  );
}
