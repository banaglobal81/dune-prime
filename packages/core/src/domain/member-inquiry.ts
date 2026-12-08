import { z } from "zod";

/* A member's one-to-one inquiry from "My account", and the team's answer shown there. */

export const MEMBER_MESSAGE_MAX = 2000;
export const MEMBER_ANSWER_MAX = 5000;

/** CRLF counts once against the limit. PostgreSQL cannot store a NUL character. */
const written = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\r\n?/g, "\n").replaceAll("\0", "").trim())
    .pipe(z.string().min(1).max(max));

export const memberInquirySchema = z.object({
  /** The stay card asked about, if any. The server checks that it is the member's own. */
  orderId: z.uuid().optional(),
  message: written(MEMBER_MESSAGE_MAX),
});

export const memberAnswerSchema = z.object({
  answer: written(MEMBER_ANSWER_MAX),
  /** When the answer being replaced was written; empty for the first one. */
  previous: z.union([z.literal(""), z.iso.datetime()]).default(""),
});

export interface MemberInquiry {
  id: string;
  userId: string;
  orderId?: string;
  message: string;
  createdAt: string;
  answer?: string;
  answeredAt?: string;
  /** The teammate's email address; not shown to the member. */
  answeredBy?: string;
}

/** With who wrote it, for the panel. */
export interface MemberInquiryEntry extends MemberInquiry {
  member: { name: string; email: string };
}
