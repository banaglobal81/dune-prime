"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";

import { SUPPORTED_LOCALES } from "@dune-prime/core/domain/inquiry";

import { strings } from "@/lib/strings";
import type { FormState } from "@/lib/types";
import type { PanelError, Result } from "@/server/panel";
import { LOGIN_PATH, SESSION_COOKIE, sessionToken, visitorIp } from "@/server/session";
import { runtime } from "@/server/runtime";

/*
 * Every action is a public endpoint: `AdminPanel` checks the caller's session and input on
 * each call. Next.js rejects cross-origin action calls.
 */

const field = (form: FormData, name: string) => String(form.get(name) ?? "");

/** A failure such as a database restart is shown in the form, keeping what was typed. */
async function guarded(work: () => Promise<FormState>): Promise<FormState> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error); // redirects are thrown too
    console.error("Admin action failed:", error instanceof Error ? error.message : error);
    return { error: strings.failed };
  }
}

/** Turns a panel result into what the form shows. */
function outcome(result: Result, messages: Partial<Record<PanelError, string>> = {}): FormState {
  if (result.ok) return { done: strings.saved };
  if (result.error === "unauthorized") redirect(LOGIN_PATH);
  return { error: messages[result.error] ?? strings.failed };
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.login(
      { email: field(form, "email"), password: field(form, "password") },
      await visitorIp(),
    );
    if (!result.ok) {
      if (result.error === "rate_limited") return { error: strings.login.rateLimited };
      if (result.error === "busy") return { error: strings.failed };
      return { error: strings.login.badCredentials };
    }
    (await cookies()).set(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: result.expiresAt,
    });
    redirect("/");
  });
}

export async function logout(): Promise<void> {
  const token = await sessionToken();
  // The cookie is removed even if the database cannot be reached.
  await runtime()
    .then(({ panel }) => panel.logout(token))
    .catch((error: unknown) => console.error("Sign-out failed:", error));
  (await cookies()).delete(SESSION_COOKIE);
  redirect(LOGIN_PATH);
}

export async function updateInquiry(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.updateInquiry(await sessionToken(), field(form, "id"), {
      status: field(form, "status"),
      owner: field(form, "owner"),
    });
    revalidatePath("/");
    return outcome(result);
  });
}

export async function createUser(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.createUser(await sessionToken(), {
      email: field(form, "email"),
      name: field(form, "name"),
      password: field(form, "password"),
    });
    revalidatePath("/users");
    return outcome(result, { email_taken: strings.users.emailTaken });
  });
}

export async function updateUser(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const change = form.has("disabled")
      ? { disabled: field(form, "disabled") === "true" }
      : { password: field(form, "password") };
    const result = await panel.updateUser(await sessionToken(), field(form, "id"), change);
    revalidatePath("/users");
    return outcome(result);
  });
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.changePassword(await sessionToken(), {
      currentPassword: field(form, "current"),
      newPassword: field(form, "next"),
    });
    return outcome(result, { bad_credentials: strings.account.wrongCurrent });
  });
}

export async function saveProduct(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const text = (locale: string) => ({
      name: field(form, `${locale}.name`),
      description: field(form, `${locale}.description`),
      terms: field(form, `${locale}.terms`),
    });
    const result = await panel.saveProduct(
      await sessionToken(),
      {
        nights: field(form, "nights"),
        price: field(form, "price"),
        validMonths: field(form, "validMonths"),
        published: form.get("published") === "on",
        texts: Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [locale, text(locale)])),
      },
      field(form, "id") || undefined,
    );
    revalidatePath("/products");
    return outcome(result, { invalid: strings.products.invalid });
  });
}

export async function addStay(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.addStay(await sessionToken(), {
      orderId: field(form, "orderId"),
      checkIn: field(form, "checkIn"),
      nights: field(form, "nights"),
      note: field(form, "note"),
    });
    revalidatePath("/vouchers");
    return outcome(result, { not_available: strings.vouchers.notAvailable });
  });
}

export async function decideStay(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.decideStay(
      await sessionToken(),
      field(form, "id"),
      field(form, "decision"),
    );
    revalidatePath("/vouchers");
    return outcome(result, { not_available: strings.vouchers.notAvailable });
  });
}
