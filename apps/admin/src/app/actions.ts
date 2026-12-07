"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { api, SESSION_COOKIE } from "@/lib/api";
import { strings } from "@/lib/strings";
import type { FormState } from "@/lib/types";

/*
 * Every action is a public endpoint. Authorisation is enforced by the API, which receives the
 * caller's session with each request; Next.js rejects cross-origin action calls.
 */

const field = (form: FormData, name: string) => String(form.get(name) ?? "");
const id = (form: FormData) => encodeURIComponent(field(form, "id"));

async function mutate(
  method: string,
  path: string,
  body: unknown,
  messages: Record<string, string> = {},
): Promise<FormState> {
  const response = await api(method, path, body).catch(() => null);
  if (response?.status === 401) redirect("/login");
  if (response?.ok) return { done: strings.saved };
  const error = ((await response?.json().catch(() => null)) as { error?: string } | null)?.error;
  return { error: messages[error ?? ""] ?? strings.failed };
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const response = await api("POST", "/auth/login", {
    email: field(form, "email"),
    password: field(form, "password"),
  }).catch(() => null);
  if (response?.status === 429) return { error: strings.login.rateLimited };
  if (response?.status === 401 || response?.status === 400) {
    return { error: strings.login.badCredentials };
  }
  if (!response?.ok) return { error: strings.failed };

  const session = (await response.json()) as {
    token: string;
    expiresAt: string;
    user: { role: string };
  };
  if (session.user.role !== "admin") return { error: strings.login.badCredentials };
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(session.expiresAt),
  });
  redirect("/");
}

export async function logout(): Promise<void> {
  await api("POST", "/auth/logout").catch(() => null);
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function updateInquiry(_: FormState, form: FormData): Promise<FormState> {
  const result = await mutate("PATCH", `/admin/inquiries/${id(form)}`, {
    status: field(form, "status"),
    owner: field(form, "owner"),
  });
  revalidatePath("/");
  return result;
}

export async function createUser(_: FormState, form: FormData): Promise<FormState> {
  const result = await mutate(
    "POST",
    "/admin/users",
    {
      email: field(form, "email"),
      name: field(form, "name"),
      password: field(form, "password"),
    },
    { email_taken: strings.users.emailTaken },
  );
  revalidatePath("/users");
  return result;
}

export async function updateUser(_: FormState, form: FormData): Promise<FormState> {
  const change = form.has("disabled")
    ? { disabled: field(form, "disabled") === "true" }
    : { password: field(form, "password") };
  const result = await mutate("PATCH", `/admin/users/${id(form)}`, change);
  revalidatePath("/users");
  return result;
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  return mutate(
    "POST",
    "/auth/password",
    { currentPassword: field(form, "current"), newPassword: field(form, "next") },
    { bad_credentials: strings.account.wrongCurrent },
  );
}
