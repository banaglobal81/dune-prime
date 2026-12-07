"use client";

import { useActionState, type ReactNode } from "react";

import type { FormState } from "@/lib/types";

/** A form bound to a server action that shows its result and blocks double submits. */
export function ActionForm({
  action,
  className,
  children,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  className?: string;
  children: ReactNode;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className={className}>
      <fieldset disabled={pending}>{children}</fieldset>
      {state.error ? (
        <p role="alert" className="error">
          {state.error}
        </p>
      ) : null}
      {state.done ? (
        <p role="status" className="done">
          {state.done}
        </p>
      ) : null}
    </form>
  );
}
