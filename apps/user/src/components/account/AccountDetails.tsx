"use client";

import { useEffect, useState } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import { Button } from "@/components/ui/Button";
import { useReloadOnReturn } from "@/hooks/useReloadOnReturn";
import { ACCOUNT_API } from "@/lib/account";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import styles from "./Account.module.css";

interface Member {
  name: string;
  email: string;
}

/** The signed-in visitor's details and sign-out. Anyone else is sent to the sign-in page. */
export function AccountDetails({ locale, copy }: { locale: LanguageCode; copy: Catalog["auth"] }) {
  useReloadOnReturn();
  const [member, setMember] = useState<Member | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const response = await fetch(ACCOUNT_API.session).catch(() => null);
      if (!active) return;
      if (response?.status === 401) {
        window.location.replace(localizedPath(locale, "login"));
        return;
      }
      const result = response?.ok
        ? ((await response.json().catch(() => null)) as { user: Member } | null)
        : null;
      if (!active) return;
      if (result) setMember(result.user);
      else setFailed(true);
    })();
    return () => {
      active = false;
    };
  }, [locale]);

  const logout = async () => {
    setFailed(false);
    const response = await fetch(ACCOUNT_API.logout, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    }).catch(() => null);
    if (response?.ok) window.location.assign(localizedPath(locale, "home"));
    else setFailed(true);
  };

  return (
    <div className={styles.form}>
      {member ? (
        <>
          <dl className={styles.details}>
            <dt>{copy.fields.name}</dt>
            <dd>{member.name}</dd>
            <dt>{copy.fields.email}</dt>
            <dd>{member.email}</dd>
          </dl>
          <div>
            <Button variant="outlineOnDark" onClick={logout}>
              {copy.account.logout}
            </Button>
          </div>
        </>
      ) : failed ? null : (
        <p>{copy.account.loading}</p>
      )}
      <p className={formStyles.formError} role="alert">
        {failed ? copy.errors.failed : null}
      </p>
    </div>
  );
}
