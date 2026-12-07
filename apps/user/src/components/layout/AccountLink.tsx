"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { SIGNED_IN_COOKIE } from "@/lib/account";

export interface AccountLinks {
  login: { href: string; label: string };
  account: { href: string; label: string };
}

const subscribe = () => () => {};
const signedIn = () => document.cookie.split("; ").includes(`${SIGNED_IN_COOKIE}=1`);

/**
 * "Log in", or "My account" for a signed-in visitor. The pages are pre-rendered, so the HTML
 * says "Log in" and the browser switches it.
 */
export function AccountLink({
  links,
  className,
  onClick,
}: {
  links: AccountLinks;
  className?: string;
  onClick?: () => void;
}) {
  const known = useSyncExternalStore(subscribe, signedIn, () => false);
  const link = known ? links.account : links.login;
  return (
    <Link href={link.href} className={className} onClick={onClick}>
      {link.label}
    </Link>
  );
}
