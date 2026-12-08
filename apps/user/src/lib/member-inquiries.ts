/** Shared by the route for members' one-to-one inquiries and the account page. */

export const MEMBER_INQUIRY_API = "/api/member-inquiries/";

/** Must match `MEMBER_MESSAGE_MAX` in `packages/core` (checked by a test). */
export const MEMBER_MESSAGE_MAX = 2000;

export interface MemberInquiryView {
  id: string;
  /** The Dubai date it was sent. */
  sentOn: string;
  /** Empty when no card was chosen. */
  cardSerial: string;
  message: string;
  /** Empty while waiting. */
  answer: string;
}

export interface MemberInquiryList {
  /** The member's cards, to choose from. */
  cards: { id: string; serial: string; name: string }[];
  inquiries: MemberInquiryView[];
}
