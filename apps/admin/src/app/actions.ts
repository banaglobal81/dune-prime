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
    revalidatePath("/", "layout"); // the count of new inquiries too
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
        value: field(form, "value"),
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

export async function deleteProduct(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.deleteProduct(
      await sessionToken(),
      field(form, "id"),
      form.get("confirmed") === "on",
    );
    revalidatePath("/products");
    // The form goes with its product, so the notice is shown on the list.
    if (result.ok) redirect("/products?deleted=1");
    return outcome(result, { not_found: strings.products.gone });
  });
}

/**
 * Back to the list with a notice at the top: the form itself, and with the "waiting" filter
 * its whole card, is gone once the stay is saved.
 */
function backToVouchers(form: FormData, emailed: boolean | null): never {
  revalidatePath("/", "layout");
  const search = new URLSearchParams({
    ...(field(form, "requests") === "1" ? { requests: "1" } : {}),
    ...(field(form, "q") ? { q: field(form, "q") } : {}),
    notice: emailed === null ? "saved" : emailed ? "sent" : "unsent",
  });
  redirect(`/vouchers?${search}`);
}

export async function addStay(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.addStay(await sessionToken(), {
      orderId: field(form, "orderId"),
      checkIn: field(form, "checkIn"),
      nights: field(form, "nights"),
      amount: field(form, "amount"),
      note: field(form, "note"),
      message: field(form, "message"),
      notify: form.get("notify") === "on",
    });
    if (result.ok) backToVouchers(form, result.emailed);
    return outcome(result, {
      invalid: strings.vouchers.badStay,
      not_available: strings.vouchers.notAvailable,
    });
  });
}

export async function decideStay(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const decision = field(form, "decision");
    const result = await panel.decideStay(
      await sessionToken(),
      field(form, "id"),
      decision,
      field(form, "message"),
      decision !== "cancelled" || form.get("notify") === "on",
      field(form, "amount"),
    );
    if (result.ok) backToVouchers(form, result.emailed);
    return outcome(result, {
      invalid: strings.vouchers.badStay,
      not_available: strings.vouchers.notAvailable,
    });
  });
}

export async function sendEmail(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.sendEmail(
      await sessionToken(),
      field(form, "target"),
      field(form, "id"),
      { subject: field(form, "subject"), message: field(form, "message") },
    );
    // The record of the attempt is shown next to the item.
    revalidatePath("/", "layout");
    if (result.ok) return { done: strings.email.sent };
    return outcome(result, {
      invalid: strings.email.invalid,
      no_mail: strings.email.notConfigured,
      not_sent: strings.email.failed,
    });
  });
}

export async function refundOrder(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const id = field(form, "id");
    const result = await panel.refund(await sessionToken(), id, {
      amount: field(form, "amount"),
      expected: field(form, "expected"),
      attempt: field(form, "attempt"),
      confirmed: form.get("confirmed") === "on",
    });
    if (result.ok) {
      revalidatePath("/", "layout");
      // Leaves the confirmation step, so that it cannot be pressed a second time.
      redirect(`/vouchers/${id}/refund?done=${result.recorded ? "1" : "late"}`);
    }
    return outcome(result, strings.refund.errors);
  });
}

export async function policyRefundOrder(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const id = field(form, "id");
    const result = await panel.policyRefund(await sessionToken(), id, {
      requestedOn: field(form, "requestedOn"),
      attempt: field(form, "attempt"),
      confirmed: form.get("confirmed") === "on",
    });
    if (result.ok) {
      revalidatePath("/", "layout");
      redirect(`/vouchers/${id}/refund?done=${result.recorded ? "1" : "late"}`);
    }
    return outcome(result, strings.refund.errors);
  });
}

export async function reopenPolicyRefund(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const id = field(form, "id");
    const result = await panel.reopenPolicyRefund(await sessionToken(), id, {
      confirmed: form.get("confirmed") === "on",
    });
    if (result.ok) {
      revalidatePath("/", "layout");
      redirect(`/vouchers/${id}/refund?done=reopened`);
    }
    return outcome(result, strings.refund.errors);
  });
}

export async function correctRefund(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const id = field(form, "id");
    const result = await panel.correctRefund(await sessionToken(), id, {
      expected: field(form, "expected"),
      recorded: field(form, "recorded"),
      confirmed: form.get("confirmed") === "on",
    });
    if (result.ok) {
      revalidatePath("/", "layout");
      redirect(`/vouchers/${id}/refund?done=corrected`);
    }
    return outcome(result, strings.refund.errors);
  });
}

export async function answerMemberInquiry(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.answerMemberInquiry(await sessionToken(), field(form, "id"), {
      answer: field(form, "answer"),
      previous: field(form, "previous"),
    });
    if (result.ok) {
      revalidatePath("/", "layout");
      // With the "waiting" filter the card is gone, so the notice is shown on the list.
      const page = Math.floor(Number(field(form, "page")));
      const search = new URLSearchParams({
        ...(field(form, "waiting") === "1" ? { waiting: "1" } : {}),
        ...(page > 1 ? { page: String(page) } : {}),
        saved: "1",
      });
      redirect(`/member-inquiries?${search}`);
    }
    return outcome(result, {
      invalid: strings.memberInquiries.invalid,
      not_available: strings.memberInquiries.changed,
    });
  });
}

/*
 * Partner companies. The keys of `createPartner` and `rotatePartnerKey` come back in `state.key`,
 * to be shown once: they are never stored or logged.
 */

export async function createPartner(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.createPartner(await sessionToken(), {
      name: field(form, "name"),
      contactEmail: field(form, "contactEmail"),
      note: field(form, "note"),
    });
    revalidatePath("/partners");
    return result.ok
      ? { done: strings.saved, key: result.key }
      : outcome(result, strings.partners.errors);
  });
}

export async function rotatePartnerKey(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.rotatePartnerKey(await sessionToken(), field(form, "id"), {
      confirmed: form.get("confirmed") === "on",
    });
    revalidatePath("/partners");
    return result.ok
      ? { done: strings.saved, key: result.key }
      : outcome(result, strings.partners.errors);
  });
}

export async function suspendPartner(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.suspendPartner(await sessionToken(), field(form, "id"), {
      confirmed: form.get("confirmed") === "on",
    });
    revalidatePath("/partners");
    return outcome(result, strings.partners.errors);
  });
}

export async function reactivatePartner(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.reactivatePartner(await sessionToken(), field(form, "id"), {
      confirmed: form.get("confirmed") === "on",
    });
    revalidatePath("/partners");
    return outcome(result, strings.partners.errors);
  });
}

export async function updatePartner(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.updatePartner(await sessionToken(), field(form, "id"), {
      contactEmail: field(form, "contactEmail"),
      note: field(form, "note"),
    });
    revalidatePath("/partners");
    return outcome(result, strings.partners.errors);
  });
}

/* Room prices and bookings. */

export async function saveRoom(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const result = await panel.saveRoom(await sessionToken(), {
      id: field(form, "id"),
      annualRent: field(form, "annualRent").trim(),
      multiplier: field(form, "multiplier").trim(),
      open: form.get("open") === "on",
    });
    revalidatePath("/rooms");
    return outcome(result, { invalid: strings.rooms.badPrice });
  });
}

export async function setRoomDates(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const action = field(form, "action");
    const result = await panel.setRoomDates(await sessionToken(), {
      roomId: field(form, "roomId"),
      from: field(form, "from"),
      to: field(form, "to"),
      action,
      // What was typed in the price box means nothing to the other two buttons.
      price: action === "price" ? field(form, "price").trim() : "",
    });
    revalidatePath("/rooms");
    return outcome(result, {
      invalid: strings.rooms.badDates,
      not_available: strings.rooms.booked,
    });
  });
}

export async function cancelBooking(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const id = field(form, "id");
    const result = await panel.cancelBooking(await sessionToken(), id, {
      confirmed: form.get("confirmed") === "on",
      message: field(form, "message"),
      notify: form.get("notify") === "on",
    });
    if (result.ok) {
      revalidatePath("/", "layout");
      const { emailed } = result;
      const done = emailed === null ? "cancelled" : emailed ? "sent" : "unsent";
      redirect(`/bookings/${id}?done=${done}`);
    }
    return outcome(result, strings.bookings.cancel.errors);
  });
}

export async function refundBooking(_: FormState, form: FormData): Promise<FormState> {
  return guarded(async () => {
    const { panel } = await runtime();
    const id = field(form, "id");
    const result = await panel.refundBooking(await sessionToken(), id, {
      amount: field(form, "amount"),
      expected: field(form, "expected"),
      attempt: field(form, "attempt"),
      confirmed: form.get("confirmed") === "on",
    });
    if (result.ok) {
      revalidatePath("/", "layout"); // the count of bookings to refund too
      // Leaves the confirmation step, so that it cannot be pressed a second time.
      redirect(`/bookings/${id}/refund?done=${result.recorded ? "refunded" : "late"}`);
    }
    return outcome(result, strings.bookings.refund.errors);
  });
}
