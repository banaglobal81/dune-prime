import type { ReactNode } from "react";

import { logout } from "@/app/actions";
import { requireAdmin } from "@/server/session";
import { strings } from "@/lib/strings";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const { panel, token, user } = await requireAdmin();
  const counts = await panel.counts(token);
  const { newInquiries, openRequests, waitingMemberInquiries, bookingConflicts } = counts.ok
    ? counts
    : { newInquiries: 0, openRequests: 0, waitingMemberInquiries: 0, bookingConflicts: 0 };
  const badge = (n: number) => (n ? <span className="badge">{n}</span> : null);
  return (
    <>
      <header>
        <strong>{strings.appName}</strong>
        {/* Plain links load the page again, so the counts are current. */}
        {/* eslint-disable @next/next/no-html-link-for-pages */}
        <nav>
          <a href="/">
            {strings.nav.inquiries}
            {badge(newInquiries)}
          </a>
          <a href={waitingMemberInquiries ? "/member-inquiries?waiting=1" : "/member-inquiries"}>
            {strings.nav.memberInquiries}
            {badge(waitingMemberInquiries)}
          </a>
          <a href="/products">{strings.nav.products}</a>
          <a href={openRequests ? "/vouchers?requests=1" : "/vouchers"}>
            {strings.nav.vouchers}
            {badge(openRequests)}
          </a>
          <a href="/rooms">{strings.nav.rooms}</a>
          <a href="/bookings">
            {strings.nav.bookings}
            {badge(bookingConflicts)}
          </a>
          <a href="/partners">{strings.nav.partners}</a>
          <a href="/users">{strings.nav.users}</a>
          <a href="/account">{strings.nav.account}</a>
        </nav>
        {/* eslint-enable @next/next/no-html-link-for-pages */}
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
