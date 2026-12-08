import { z } from "zod";

/* Emails the team sends from the panel, and the record kept of them. */

/** Browsers send line breaks as CRLF, which would also count twice against a limit. */
const typed = z.string().transform((value) => value.replace(/\r\n?/g, "\n").trim());

/** A subject is one line: no control characters, so it cannot add mail headers. */
export const teamEmailSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .regex(/^\P{Cc}*$/u),
  message: typed.pipe(z.string().min(1).max(5000)),
});

/** The optional words added to an email about a stay. */
export const stayMessageSchema = typed.pipe(z.string().max(1000)).default("");

/** What an email is about: an inquiry, or a voucher order. */
export type EmailTarget = "inquiry" | "order";

export interface SentEmail {
  id: string;
  target: EmailTarget;
  targetId: string;
  subject: string;
  /** What the teammate typed; empty for a notice sent without a message. */
  message: string;
  /** The teammate's email address. */
  sentBy: string;
  sentAt: string;
  /** The mail provider did not accept it. */
  failed: boolean;
}
