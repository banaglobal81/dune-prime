import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import type { AdminUser } from "./types";

const production = process.env.NODE_ENV === "production";
/** "__Host-" pins the cookie to this host over HTTPS; browsers refuse it on plain http. */
export const SESSION_COOKIE = production ? "__Host-dp_admin" : "dp_admin";

function apiUrl(): string {
  const url = process.env.API_URL ?? (production ? "" : "http://localhost:4000");
  if (!url) throw new Error("API_URL is not set");
  return url.replace(/\/$/, "");
}

/** One call to the inquiry API, with the session of the person using the panel. */
export async function api(method: string, path: string, body?: unknown): Promise<Response> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Tells the API who the visitor is, so sign-in limits apply to them and not to this server.
  const visitor = (await headers()).get("x-real-ip");
  const secret = process.env.PANEL_SECRET;
  return fetch(`${apiUrl()}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(visitor && secret ? { "X-Panel-Client-IP": visitor, "X-Panel-Secret": secret } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
}

/** The signed-in admin; anyone else is sent to the sign-in page. */
export const requireAdmin = cache(async (): Promise<AdminUser> => {
  if (!(await cookies()).has(SESSION_COOKIE)) redirect("/login");
  const response = await api("GET", "/auth/me");
  if (response.status === 401) redirect("/login");
  if (!response.ok) throw new Error(`Inquiry API ${response.status}`);
  const { user } = (await response.json()) as { user: AdminUser };
  if (user.role !== "admin") redirect("/login");
  return user;
});

/** Data for a page. The API checks the session again on every request. */
export async function load<T>(path: string): Promise<T> {
  await requireAdmin();
  const response = await api("GET", path);
  if (!response.ok) throw new Error(`Inquiry API ${response.status}`);
  return (await response.json()) as T;
}
