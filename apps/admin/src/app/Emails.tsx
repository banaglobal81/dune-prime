import type { EmailTarget, SentEmail } from "@dune-prime/core/domain/message";

import { sendEmail } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { when } from "@/lib/format";
import { strings } from "@/lib/strings";

const t = strings.email;

/** What was sent about one inquiry or voucher, and a form to write to that person. */
export function Emails({
  target,
  id,
  sent,
  canEmail,
}: {
  target: EmailTarget;
  id: string;
  sent: SentEmail[];
  canEmail: boolean;
}) {
  const mine = sent.filter((email) => email.targetId === id);
  return (
    <>
      {mine.length ? <p className="muted">{t.history}</p> : null}
      {mine.map((email) => (
        <details key={email.id}>
          <summary>
            {when.format(new Date(email.sentAt))} · {email.sentBy} · {email.subject}
            {email.failed ? <strong className="error"> · {t.notSent}</strong> : null}
          </summary>
          {email.message ? <p className="message">{email.message}</p> : null}
        </details>
      ))}
      <details>
        <summary>{t.open}</summary>
        {canEmail ? (
          <ActionForm action={sendEmail} className="stack" keepInput>
            <input type="hidden" name="target" value={target} />
            <input type="hidden" name="id" value={id} />
            <label>
              {t.subject}
              <input name="subject" required maxLength={150} />
            </label>
            <label>
              {t.message}
              <textarea name="message" rows={6} required maxLength={5000} />
            </label>
            <p className="muted">{t.hint}</p>
            <button type="submit">{t.submit}</button>
          </ActionForm>
        ) : (
          <p className="error">{t.notConfigured}</p>
        )}
      </details>
    </>
  );
}
