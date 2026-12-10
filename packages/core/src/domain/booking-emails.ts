import { money, ROOM_NAMES, bookingState, FREE_CANCEL_DAYS, type GuestBooking } from "./booking";
import type { SupportedLocale } from "./inquiry";
import type { EmailMessage } from "../ports";

/** Emails about room bookings. They repeat nothing the guest typed. */

interface Copy {
  greeting: string;
  signature: string;
  room: string;
  checkIn: string;
  checkOut: string;
  total: string;
  confirmed: { subject: string; intro: string; next: string; cancel: string };
  conflict: { subject: string; intro: string };
  cancelled: { subject: string; intro: string };
}

const COPY: Record<SupportedLocale, Copy> = {
  en: {
    greeting: "Hello,",
    signature: "Dune Prime Holiday Homes L.L.C.",
    room: "Home",
    checkIn: "Check-in",
    checkOut: "Check-out",
    total: "Paid",
    confirmed: {
      subject: "Your booking is confirmed · Dune Prime",
      intro: "We have received your payment, and your booking is confirmed.",
      next: "Our team will send you the arrival details before your stay. You can see the booking in My account:",
      cancel: `A cancellation asked for at least ${FREE_CANCEL_DAYS} days before check-in is refunded in full. Later cancellations are not refunded. To cancel, write to us from My account.`,
    },
    conflict: {
      subject: "About your booking payment · Dune Prime",
      intro:
        "We have received your payment, but these dates are no longer free, so the booking is not confirmed. Our team will contact you and refund the payment.",
    },
    cancelled: {
      subject: "Your booking has been cancelled · Dune Prime",
      intro: "The booking below has been cancelled. Any refund is made to the card you paid with.",
    },
  },
  ko: {
    greeting: "안녕하세요.",
    signature: "Dune Prime Holiday Homes L.L.C.",
    room: "객실",
    checkIn: "체크인",
    checkOut: "체크아웃",
    total: "결제 금액",
    confirmed: {
      subject: "예약이 확정되었습니다 · Dune Prime",
      intro: "결제가 확인되어 예약이 확정되었습니다.",
      next: "투숙 전에 도착 안내를 보내 드립니다. 예약 내역은 내 계정에서 확인할 수 있습니다.",
      cancel: `체크인 ${FREE_CANCEL_DAYS}일 전까지 취소를 요청하시면 전액 환불됩니다. 그 이후의 취소는 환불되지 않습니다. 취소는 내 계정에서 문의를 남겨 주세요.`,
    },
    conflict: {
      subject: "예약 결제 안내 · Dune Prime",
      intro:
        "결제는 접수되었지만 해당 날짜가 이미 마감되어 예약이 확정되지 않았습니다. 담당자가 연락드리고 결제 금액을 환불해 드립니다.",
    },
    cancelled: {
      subject: "예약이 취소되었습니다 · Dune Prime",
      intro: "아래 예약이 취소되었습니다. 환불 금액이 있으면 결제하신 카드로 돌려드립니다.",
    },
  },
  th: {
    greeting: "สวัสดี",
    signature: "Dune Prime Holiday Homes L.L.C.",
    room: "ที่พัก",
    checkIn: "เช็กอิน",
    checkOut: "เช็กเอาต์",
    total: "ยอดที่ชำระ",
    confirmed: {
      subject: "ยืนยันการจองของคุณแล้ว · Dune Prime",
      intro: "เราได้รับการชำระเงินแล้ว การจองของคุณได้รับการยืนยัน",
      next: "ทีมงานจะส่งรายละเอียดการเข้าพักให้คุณก่อนวันเข้าพัก คุณดูการจองได้ใน “บัญชีของฉัน”:",
      cancel: `หากคุณขอยกเลิกอย่างน้อย ${FREE_CANCEL_DAYS} วันก่อนวันเช็กอิน เราจะคืนเงินเต็มจำนวน การยกเลิกหลังจากนั้นจะไม่ได้รับเงินคืน หากต้องการยกเลิก โปรดส่งคำถามถึงเราจาก “บัญชีของฉัน”`,
    },
    conflict: {
      subject: "เกี่ยวกับการชำระเงินค่าจอง · Dune Prime",
      intro:
        "เราได้รับการชำระเงินแล้ว แต่วันดังกล่าวไม่ว่างแล้ว การจองจึงไม่ได้รับการยืนยัน ทีมงานจะติดต่อคุณและคืนเงินให้",
    },
    cancelled: {
      subject: "การจองของคุณถูกยกเลิกแล้ว · Dune Prime",
      intro: "การจองด้านล่างถูกยกเลิกแล้ว หากมีการคืนเงิน เราจะคืนเข้าบัตรที่คุณใช้ชำระเงิน",
    },
  },
  zh: {
    greeting: "您好：",
    signature: "Dune Prime Holiday Homes L.L.C.",
    room: "房源",
    checkIn: "入住日期",
    checkOut: "退房日期",
    total: "支付金额",
    confirmed: {
      subject: "您的预订已确认 · Dune Prime",
      intro: "我们已收到您的付款，预订已确认。",
      next: "我们的团队会在您入住前将入住须知发送给您。您可以在“我的账户”中查看预订：",
      cancel: `如您在入住日前至少 ${FREE_CANCEL_DAYS} 天申请取消，我们将全额退款；晚于此期限的取消不予退款。如需取消，请在“我的账户”中联系我们。`,
    },
    conflict: {
      subject: "关于您的预订付款 · Dune Prime",
      intro:
        "我们已收到您的付款，但所选日期已不再可订，因此预订未能确认。我们的团队会与您联系并退还款项。",
    },
    cancelled: {
      subject: "您的预订已取消 · Dune Prime",
      intro: "以下预订已取消。如有退款，将退回您支付时使用的银行卡。",
    },
  },
  ja: {
    greeting: "お客様",
    signature: "Dune Prime Holiday Homes L.L.C.",
    room: "物件",
    checkIn: "チェックイン",
    checkOut: "チェックアウト",
    total: "お支払い額",
    confirmed: {
      subject: "ご予約が確定しました · Dune Prime",
      intro: "お支払いを確認し、ご予約が確定しました。",
      next: "ご宿泊の前に、担当チームから到着のご案内をお送りします。ご予約は「マイアカウント」でご確認いただけます。",
      cancel: `チェックインの${FREE_CANCEL_DAYS}日前までにキャンセルをお申し出いただいた場合は、全額を返金します。それ以降のキャンセルは返金されません。キャンセルをご希望の場合は、「マイアカウント」からご連絡ください。`,
    },
    conflict: {
      subject: "ご予約のお支払いについて · Dune Prime",
      intro:
        "お支払いは受け付けましたが、ご希望の日程はすでに埋まっていたため、ご予約は確定していません。担当チームよりご連絡のうえ、返金いたします。",
    },
    cancelled: {
      subject: "ご予約はキャンセルされました · Dune Prime",
      intro:
        "以下のご予約はキャンセルされました。返金がある場合は、お支払いに使用したカードに返金します。",
    },
  },
};

const details = (booking: GuestBooking, copy: Copy) => [
  `${copy.room}: ${ROOM_NAMES[booking.roomId]}`,
  `${copy.checkIn}: ${booking.checkIn}`,
  `${copy.checkOut}: ${booking.checkOut}`,
  `${copy.total}: ${money(booking.amount, booking.currency)}`,
];

const message = (booking: GuestBooking, subject: string, lines: string[], replyTo?: string) => ({
  to: [booking.guest.email],
  subject,
  text: lines.join("\n"),
  replyTo,
});

/** To the guest once the payment arrives, confirmed or not. */
export function bookingPaidEmail(
  booking: GuestBooking,
  link: string,
  replyTo?: string,
): EmailMessage {
  const copy = COPY[booking.locale];
  const confirmed = bookingState(booking) !== "conflict";
  const part = confirmed ? copy.confirmed : copy.conflict;
  return message(
    booking,
    part.subject,
    [
      copy.greeting,
      "",
      part.intro,
      "",
      ...details(booking, copy),
      ...(confirmed ? ["", copy.confirmed.next, "", link, "", copy.confirmed.cancel] : []),
      "",
      copy.signature,
    ],
    replyTo,
  );
}

/** To the guest when the team cancels. `note` is what the teammate wrote, if anything. */
export function bookingCancelledEmail(
  booking: GuestBooking,
  note: string,
  replyTo?: string,
): EmailMessage {
  const copy = COPY[booking.locale];
  return message(
    booking,
    copy.cancelled.subject,
    [
      copy.greeting,
      "",
      copy.cancelled.intro,
      "",
      ...details(booking, copy),
      ...(note ? ["", note] : []),
      "",
      copy.signature,
    ],
    replyTo,
  );
}

/** To the team about a paid booking. The details are in the panel. */
export function bookingNoticeEmail(booking: GuestBooking, to: string): EmailMessage {
  const conflict = bookingState(booking) === "conflict";
  return {
    to: [to],
    subject: conflict
      ? `[환불 필요] 날짜가 겹친 결제 · ${booking.checkIn}`
      : `새 객실 예약 · ${booking.checkIn}`,
    text: [
      conflict
        ? "결제되었지만 날짜가 이미 마감된 예약입니다. 관리자에서 확인하고 환불해 주세요."
        : "객실 예약이 결제되었습니다. 상세 내용은 관리자의 객실 예약에서 확인하세요.",
      "",
      ROOM_NAMES[booking.roomId],
      `${booking.checkIn} → ${booking.checkOut}`,
      money(booking.amount, booking.currency),
    ].join("\n"),
  };
}
