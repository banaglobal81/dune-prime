import Link from "next/link";
import type { ReactNode } from "react";

import { logout } from "@/app/actions";
import { requireAdmin } from "@/server/session";
import { strings } from "@/lib/strings";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const { user } = await requireAdmin();
  return (
    <>
      <header>
        <strong>{strings.appName}</strong>
        <nav>
          <Link href="/">{strings.nav.inquiries}</Link>
          <Link href="/products">{strings.nav.products}</Link>
          <Link href="/vouchers">{strings.nav.vouchers}</Link>
          <Link href="/users">{strings.nav.users}</Link>
          <Link href="/account">{strings.nav.account}</Link>
        </nav>
        <form action={logout}>
          <span>{user.email}</span>
          <button type="submit" className="quiet">
            {strings.nav.signOut}
          </button>
        </form>
      </header>
      <main>{children}</main>
    </>
  );
}
