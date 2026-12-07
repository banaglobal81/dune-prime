/** Shared by the account routes and the pages that call them. */

/** Readable by the page: only says whether to show "My account" instead of "Log in". */
export const SIGNED_IN_COOKIE = "dp_signed_in";

export const ACCOUNT_API = {
  signup: "/api/auth/signup/",
  login: "/api/auth/login/",
  logout: "/api/auth/logout/",
  session: "/api/auth/session/",
  verify: "/api/auth/verify/",
  forgot: "/api/auth/forgot/",
  reset: "/api/auth/reset/",
  googleStart: "/api/auth/google/start/",
  googlePending: "/api/auth/google/pending/",
  googleComplete: "/api/auth/google/complete/",
} as const;

/** Must match `PASSWORD_MIN_LENGTH` in `packages/core` (checked by a test). */
export const PASSWORD_MIN_LENGTH = 10;
