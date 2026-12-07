import type { strings } from "./strings";

/** Shapes returned by the inquiry API (apps/inquiry-api, src/http/admin.ts). */
export type InquiryStatus = keyof typeof strings.statuses;

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "member";
  disabledAt?: string;
}

export interface Inquiry {
  id: string;
  receivedAt: string;
  name: string;
  email: string;
  phone: string;
  type: keyof typeof strings.types;
  message: string;
  locale: string;
  status: InquiryStatus;
  owner: { name: string };
}

export interface FormState {
  error?: string;
  done?: string;
}
