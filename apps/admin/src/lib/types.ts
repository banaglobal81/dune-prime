/** What an admin form shows after it is submitted. */
export interface FormState {
  error?: string;
  done?: string;
  /** A partner key, shown once: it cannot be read again. */
  key?: string;
}
