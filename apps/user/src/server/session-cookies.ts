import type { Session } from "@dune-prime/core/services/AuthService";

import { SIGNED_IN_COOKIE } from "../lib/account";

/** The visitor's session cookie, plus a readable flag that only switches the header link. */
export function sessionCookies(secure: boolean) {
  const name = secure ? "__Host-dp_member" : "dp_member";

  function headers(token: string, expires: Date): Headers {
    const common = `Path=/; SameSite=Lax; Expires=${expires.toUTCString()}${secure ? "; Secure" : ""}`;
    const result = new Headers();
    result.append("Set-Cookie", `${name}=${token}; HttpOnly; ${common}`);
    result.append("Set-Cookie", `${SIGNED_IN_COOKIE}=${token ? "1" : ""}; ${common}`);
    return result;
  }

  return {
    name,
    signedIn: (session: Session) => headers(session.token, session.expiresAt),
    signedOut: () => headers("", new Date(0)),
  };
}

export function readCookie(request: Request, name: string): string | undefined {
  return (
    request.headers
      .get("cookie")
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`))
      ?.slice(name.length + 1) || undefined
  );
}
