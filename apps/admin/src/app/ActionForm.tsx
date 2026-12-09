"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";

import type { FormState } from "@/lib/types";

import { KeyNotice } from "./KeyNotice";

/** A form bound to a server action that shows its result and blocks double submits. */
export function ActionForm({
  action,
  className,
  keepInput,
  children,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  className?: string;
  /** For long forms: what was typed survives a failure; the form resets only on success. */
  keepInput?: boolean;
  children: ReactNode;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (keepInput && state.done) form.current?.reset();
  }, [keepInput, state]);
  // A form `action` is reset by React after every submit; submitting by hand is not.
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // With the submitter, so that the pressed button's value is sent too.
    const { submitter } = event.nativeEvent as SubmitEvent;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => submit(data));
  };
  return (
    <form
      ref={form}
      action={keepInput ? undefined : submit}
      onSubmit={keepInput ? send : undefined}
      className={className}
    >
      <fieldset disabled={pending}>{children}</fieldset>
      {state.error ? (
        <p role="alert" className="error">
          {state.error}
        </p>
      ) : null}
      {state.key ? <KeyNotice secret={state.key} /> : null}
      {state.done ? (
        <p role="status" className="done">
          {state.done}
        </p>
      ) : null}
    </form>
  );
}
