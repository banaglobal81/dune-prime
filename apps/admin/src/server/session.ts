import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { clientIp } from "@dune-prime/core/security/client-ip";

import { runtime } from "./runtime";

const production = process.env.NODE_ENV === "production";
/** "__Host-" pins the cookie to this host over HTTPS; browsers refuse it on plain http. */
export const SESSION_COOKIE = production ? "__Host-dp_admin" : "dp_admin";
export const LOGIN_PATH = "/login";

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function visitorIp(): Promise<string | undefined> {
  return clientIp(await headers());
}

/** The signed-in admin; anyone else is sent to the sign-in page. */
export const requireAdmin = cache(async () => {
  const token = await sessionToken();
  if (!token) redirect(LOGIN_PATH);
  const { panel } = await runtime();
  const user = await panel.currentAdmin(token);
  if (!user) redirect(LOGIN_PATH);
  return { panel, token, user };
});
