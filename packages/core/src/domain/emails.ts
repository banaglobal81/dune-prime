import type { InquiryRecord, SupportedLocale } from "./inquiry";
import { balanceOf, maskSerial, textFor, usd, type Voucher } from "./voucher";
import type { EmailMessage } from "../ports";

/**
 * Email copy. The auto-reply follows the site's tone and legal line: no figures and
 * no promises; a person replies, usually the same day.
 *
 * Emails go to whatever address was typed into a form, so they repeat nothing else that was typed
 * (not even the name): nobody can use them to send their own words from our domain.
 */

/** The closing of the emails a person is expected to answer. */
const SIGNATURE: Record<SupportedLocale, string[]> = {
  en: [
    "Kind regards,",
    "Dune Prime Holiday Homes L.L.C.",
    "DET Licence 1657365 · Dubai, United Arab Emirates",
    "https://dunepr.com",
  ],
  ko: [
    "감사합니다.",
    "Dune Prime Holiday Homes L.L.C.",
    "DET 상업 라이선스 1657365 · 두바이, 아랍에미리트",
    "https://dunepr.com/ko/",
  ],
  th: [
    "ขอแสดงความนับถือ",
    "Dune Prime Holiday Homes L.L.C.",
    "ใบอนุญาต DET เลขที่ 1657365 · ดูไบ สหรัฐอาหรับเอมิเรตส์",
    "https://dunepr.com/th/",
  ],
  zh: [
    "此致",
    "Dune Prime Holiday Homes L.L.C.",
    "DET 许可证号 1657365 · 阿拉伯联合酋长国迪拜",
    "https://dunepr.com/zh/",
  ],
  ja: [
    "よろしくお願いいたします。",
    "Dune Prime Holiday Homes L.L.C.",
    "DET ライセンス 1657365 · アラブ首長国連邦ドバイ",
    "https://dunepr.com/ja/",
  ],
};

const AUTO_REPLY: Record<SupportedLocale, { subject: string; body: string }> = {
  en: {
    subject: "We have your message · Dune Prime",
    body: [
      "Hello,",
      "",
      "Thank you for writing to Dune Prime Holiday Homes. We have your inquiry, and a member of our team will reply personally, usually within the same day (9:00 to 21:00, Gulf Standard Time).",
      "",
      "If you would like to add anything, simply reply to this email.",
      "",
      ...SIGNATURE.en,
    ].join("\n"),
  },
  ko: {
    subject: "문의가 접수되었습니다 · Dune Prime",
    body: [
      "안녕하세요.",
      "",
      "Dune Prime Holiday Homes에 문의해 주셔서 감사합니다. 문의 내용을 잘 받았으며, 담당자가 대부분 당일에 직접 답변드립니다(두바이 시간 오전 9시~오후 9시).",
      "",
      "추가로 전하실 내용이 있으면 이 메일에 회신해 주세요.",
      "",
      ...SIGNATURE.ko,
    ].join("\n"),
  },
  th: {
    subject: "เราได้รับข้อความของคุณแล้ว · Dune Prime",
    body: [
      "สวัสดี",
      "",
      "ขอบคุณที่ติดต่อ Dune Prime Holiday Homes เราได้รับข้อความของคุณแล้ว และเจ้าหน้าที่จะตอบกลับด้วยตนเอง โดยปกติภายในวันเดียวกัน (เวลา 9:00 ถึง 21:00 น. ตามเวลาดูไบ)",
      "",
      "หากต้องการแจ้งข้อมูลเพิ่มเติม สามารถตอบกลับอีเมลฉบับนี้ได้เลย",
      "",
      ...SIGNATURE.th,
    ].join("\n"),
  },
  zh: {
    subject: "我们已收到您的留言 · Dune Prime",
    body: [
      "您好：",
      "",
      "感谢您联系 Dune Prime Holiday Homes。我们已收到您的咨询，团队成员将亲自回复您，通常在当天内（迪拜时间 9:00 至 21:00）。",
      "",
      "如需补充任何内容，直接回复本邮件即可。",
      "",
      ...SIGNATURE.zh,
    ].join("\n"),
  },
  ja: {
    subject: "お問い合わせを受け付けました · Dune Prime",
    body: [
      "お客様",
      "",
      "Dune Prime Holiday Homes へのお問い合わせ、ありがとうございます。内容を受け付けました。担当者より直接ご返信いたします。通常は当日中（ドバイ時間 9:00〜21:00）にお返事します。",
      "",
      "追加のご連絡がございましたら、このメールにそのままご返信ください。",
      "",
      ...SIGNATURE.ja,
    ].join("\n"),
  },
};

export function autoReplyEmail(record: InquiryRecord, replyTo?: string): EmailMessage {
  const copy = AUTO_REPLY[record.locale];
  return {
    to: [record.email],
    subject: copy.subject,
    text: copy.body,
    replyTo: record.owner.email ?? replyTo,
  };
}

/* Account emails. */

export type AccountEmail = "verify" | "reset" | "exists";

interface AccountCopy {
  greeting: string;
  signature: string;
  verify: { subject: string; lines: [string, string] };
  reset: { subject: string; lines: [string, string] };
  exists: { subject: string; lines: [string, string] };
}

/** Each pair is the text before the link and the text after it. */
const ACCOUNT: Record<SupportedLocale, AccountCopy> = {
  en: {
    greeting: "Hello,",
    signature: "Dune Prime Holiday Homes L.L.C.",
    verify: {
      subject: "Confirm your email · Dune Prime",
      lines: [
        "Open this link and enter the password you chose to finish creating your account:",
        "The link works for 24 hours. If you did not sign up, ignore this email.",
      ],
    },
    reset: {
      subject: "Set a new password · Dune Prime",
      lines: [
        "Open this link to set a new password for your account:",
        "The link works for 1 hour. If you did not ask for it, ignore this email: your password stays as it is.",
      ],
    },
    exists: {
      subject: "You already have an account · Dune Prime",
      lines: [
        "Someone tried to sign up with this email address, which already has an account. If you forgot your password, you can set a new one here:",
        "If this was not you, ignore this email: nothing has changed.",
      ],
    },
  },
  ko: {
    greeting: "안녕하세요.",
    signature: "Dune Prime Holiday Homes L.L.C.",
    verify: {
      subject: "이메일 인증을 완료해 주세요 · Dune Prime",
      lines: [
        "아래 링크를 열고 가입할 때 정한 비밀번호를 입력하면 가입이 완료됩니다.",
        "링크는 24시간 동안 사용할 수 있습니다. 가입하신 적이 없다면 이 메일을 무시해 주세요.",
      ],
    },
    reset: {
      subject: "비밀번호 재설정 안내 · Dune Prime",
      lines: [
        "아래 링크를 열어 새 비밀번호를 설정해 주세요.",
        "링크는 1시간 동안 사용할 수 있습니다. 요청하신 적이 없다면 이 메일을 무시해 주세요. 비밀번호는 그대로 유지됩니다.",
      ],
    },
    exists: {
      subject: "이미 가입된 계정이 있습니다 · Dune Prime",
      lines: [
        "이미 계정이 있는 이메일 주소로 가입 시도가 있었습니다. 비밀번호를 잊으셨다면 아래에서 새로 설정하실 수 있습니다.",
        "본인이 아니라면 이 메일을 무시해 주세요. 변경된 내용은 없습니다.",
      ],
    },
  },
  th: {
    greeting: "สวัสดี",
    signature: "Dune Prime Holiday Homes L.L.C.",
    verify: {
      subject: "ยืนยันอีเมลของคุณ · Dune Prime",
      lines: [
        "เปิดลิงก์นี้และกรอกรหัสผ่านที่คุณตั้งไว้ เพื่อสร้างบัญชีให้เสร็จสมบูรณ์",
        "ลิงก์ใช้ได้ 24 ชั่วโมง หากคุณไม่ได้สมัคร โปรดละเว้นอีเมลนี้",
      ],
    },
    reset: {
      subject: "ตั้งรหัสผ่านใหม่ · Dune Prime",
      lines: [
        "เปิดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ",
        "ลิงก์ใช้ได้ 1 ชั่วโมง หากคุณไม่ได้ขอ โปรดละเว้นอีเมลนี้ รหัสผ่านของคุณจะไม่เปลี่ยนแปลง",
      ],
    },
    exists: {
      subject: "คุณมีบัญชีอยู่แล้ว · Dune Prime",
      lines: [
        "มีการพยายามสมัครด้วยอีเมลนี้ซึ่งมีบัญชีอยู่แล้ว หากคุณลืมรหัสผ่าน ตั้งใหม่ได้ที่นี่",
        "หากไม่ใช่คุณ โปรดละเว้นอีเมลนี้ ไม่มีสิ่งใดเปลี่ยนแปลง",
      ],
    },
  },
  zh: {
    greeting: "您好：",
    signature: "Dune Prime Holiday Homes L.L.C.",
    verify: {
      subject: "请验证您的邮箱 · Dune Prime",
      lines: [
        "打开以下链接并输入您注册时设置的密码，即可完成账户创建：",
        "链接 24 小时内有效。如果您没有注册，请忽略本邮件。",
      ],
    },
    reset: {
      subject: "设置新密码 · Dune Prime",
      lines: [
        "打开以下链接，为您的账户设置新密码：",
        "链接 1 小时内有效。如果您没有提出请求，请忽略本邮件，您的密码保持不变。",
      ],
    },
    exists: {
      subject: "您已有账户 · Dune Prime",
      lines: [
        "有人尝试使用此邮箱地址注册，而该地址已有账户。如果您忘记了密码，可在此设置新密码：",
        "如果不是您本人操作，请忽略本邮件，账户没有任何变化。",
      ],
    },
  },
  ja: {
    greeting: "お客様",
    signature: "Dune Prime Holiday Homes L.L.C.",
    verify: {
      subject: "メールアドレスの確認 · Dune Prime",
      lines: [
        "次のリンクを開き、登録時に設定したパスワードを入力すると、アカウントの作成が完了します。",
        "リンクの有効期間は24時間です。登録した覚えがない場合は、このメールを破棄してください。",
      ],
    },
    reset: {
      subject: "パスワードの再設定 · Dune Prime",
      lines: [
        "次のリンクを開き、アカウントの新しいパスワードを設定してください。",
        "リンクの有効期間は1時間です。お心当たりがない場合は、このメールを破棄してください。パスワードは変更されません。",
      ],
    },
    exists: {
      subject: "すでにアカウントがあります · Dune Prime",
      lines: [
        "すでにアカウントがあるメールアドレスで、会員登録の操作がありました。パスワードをお忘れの場合は、こちらで再設定できます。",
        "お心当たりがない場合は、このメールを破棄してください。変更はありません。",
      ],
    },
  },
};

export function accountEmail(
  kind: AccountEmail,
  to: string,
  locale: SupportedLocale,
  link: string,
  replyTo?: string,
): EmailMessage {
  const copy = ACCOUNT[locale];
  const { subject, lines } = copy[kind];
  const text = [copy.greeting, "", lines[0], "", link, "", lines[1], "", copy.signature];
  return { to: [to], subject, text: text.join("\n"), replyTo };
}

/* Stay card purchase. */

const PURCHASE: Record<
  SupportedLocale,
  {
    subject: string;
    intro: string;
    serial: string;
    value: string;
    until: string;
    terms: string;
    next: string;
  }
> = {
  en: {
    subject: "Your stay card · Dune Prime",
    intro: "Thank you. We have received your payment, and your stay card is ready.",
    serial: "Card number",
    value: "Card value (paid)",
    until: "Nights up to",
    terms: "Terms you agreed to",
    next: "Request your dates in My account. A request is not a booking until our team confirms it.",
  },
  ko: {
    subject: "숙박 카드 구매가 완료되었습니다 · Dune Prime",
    intro: "감사합니다. 결제가 확인되어 숙박 카드가 발급되었습니다.",
    serial: "카드 번호",
    value: "카드 금액 (결제 금액)",
    until: "숙박 가능 기한",
    terms: "동의하신 이용 조건",
    next: "‘내 계정’에서 원하는 날짜를 요청해 주세요. 팀이 확정하기 전까지는 예약이 아닙니다.",
  },
  th: {
    subject: "บัตรเข้าพักของคุณ · Dune Prime",
    intro: "ขอบคุณ เราได้รับการชำระเงินแล้ว บัตรเข้าพักของคุณพร้อมใช้งาน",
    serial: "หมายเลขบัตร",
    value: "มูลค่าบัตร (ยอดที่ชำระ)",
    until: "เข้าพักได้ถึงคืนวันที่",
    terms: "ข้อกำหนดที่คุณยอมรับ",
    next: "ขอวันเข้าพักได้ที่ “บัญชีของฉัน” คำขอยังไม่ถือเป็นการจองจนกว่าทีมงานจะยืนยัน",
  },
  zh: {
    subject: "您的住宿卡 · Dune Prime",
    intro: "感谢您。我们已收到付款，您的住宿卡已生效。",
    serial: "卡号",
    value: "卡面金额（已支付）",
    until: "最晚可入住日期",
    terms: "您已同意的条款",
    next: "请在“我的账户”中提交入住日期。经我们团队确认后，预订方才成立。",
  },
  ja: {
    subject: "宿泊カードのご購入ありがとうございます · Dune Prime",
    intro: "お支払いを確認しました。宿泊カードをご利用いただけます。",
    serial: "カード番号",
    value: "カード金額（お支払い額）",
    until: "ご利用期限（宿泊日）",
    terms: "同意いただいた利用条件",
    next: "「マイアカウント」からご希望の日程をお送りください。担当者が確定するまで予約は成立しません。",
  },
};

export function purchaseEmail(voucher: Voucher, link: string, replyTo?: string): EmailMessage {
  const copy = PURCHASE[voucher.locale];
  const { name, terms } = textFor(voucher.texts, voucher.locale);
  const text = [
    ACCOUNT[voucher.locale].greeting,
    "",
    copy.intro,
    "",
    name,
    `${copy.serial}: ${voucher.serial}`,
    `${copy.value}: ${usd(voucher.value)}`,
    `${copy.until}: ${voucher.validUntil}`,
    "",
    copy.next,
    "",
    link,
    "",
    `${copy.terms}:`,
    terms,
    "",
    ACCOUNT[voucher.locale].signature,
  ];
  return { to: [voucher.buyer.email], subject: copy.subject, text: text.join("\n"), replyTo };
}

/* Partner redemption: the code that lets a partner platform take the card's balance. */

const REDEMPTION: Record<
  SupportedLocale,
  {
    subject: string;
    intro: (partner: string) => string;
    serial: string;
    amount: string;
    code: string;
    effect: (partner: string) => string;
    care: string;
  }
> = {
  en: {
    subject: "Your stay card code · Dune Prime",
    intro: (partner) => `A request was made to use your stay card at ${partner}.`,
    serial: "Card number",
    amount: "Amount",
    code: "Code",
    effect: (partner) =>
      `Entering this code uses the whole balance of your card at ${partner}. The card cannot be refunded after that. Date requests still waiting for our answer are cancelled.`,
    care: "Do not share this code with anyone else. If you did not ask for it, ignore this email.",
  },
  ko: {
    subject: "숙박 카드 인증 코드 · Dune Prime",
    intro: (partner) => `${partner}에서 숙박 카드를 사용하려는 요청이 접수되었습니다.`,
    serial: "카드 번호",
    amount: "금액",
    code: "인증 코드",
    effect: (partner) =>
      `이 코드를 입력하면 카드의 잔액 전부가 ${partner}에서 사용됩니다. 그 이후에는 카드를 환불받을 수 없습니다. 아직 답변을 기다리는 날짜 요청은 취소됩니다.`,
    care: "이 코드를 다른 사람에게 알려주지 마세요. 요청하신 적이 없다면 이 메일을 무시해 주세요.",
  },
  th: {
    subject: "รหัสสำหรับบัตรเข้าพักของคุณ · Dune Prime",
    intro: (partner) => `มีคำขอใช้บัตรเข้าพักของคุณที่ ${partner}`,
    serial: "หมายเลขบัตร",
    amount: "จำนวนเงิน",
    code: "รหัส",
    effect: (partner) =>
      `เมื่อกรอกรหัสนี้ ยอดคงเหลือทั้งหมดในบัตรของคุณจะถูกใช้ที่ ${partner} และหลังจากนั้นจะขอคืนเงินบัตรไม่ได้ คำขอวันเข้าพักที่ยังรอคำตอบจากเราจะถูกยกเลิก`,
    care: "โปรดอย่าบอกรหัสนี้แก่ผู้อื่น หากคุณไม่ได้ขอ โปรดละเว้นอีเมลนี้",
  },
  zh: {
    subject: "您的住宿卡验证码 · Dune Prime",
    intro: (partner) => `我们收到了在 ${partner} 使用您住宿卡的请求。`,
    serial: "卡号",
    amount: "金额",
    code: "验证码",
    effect: (partner) =>
      `输入此验证码后，您卡内的全部余额将在 ${partner} 使用，此后该卡不可退款。尚待我们答复的日期申请将被取消。`,
    care: "请勿将此验证码告诉他人。如果不是您本人操作，请忽略本邮件。",
  },
  ja: {
    subject: "宿泊カードの認証コード · Dune Prime",
    intro: (partner) => `${partner} で宿泊カードを利用するリクエストがありました。`,
    serial: "カード番号",
    amount: "金額",
    code: "認証コード",
    effect: (partner) =>
      `このコードを入力すると、カードの残高全額が ${partner} で利用されます。その後、カードの返金はできません。当社の回答をお待ちの日程リクエストは取り消されます。`,
    care: "このコードは他の人に教えないでください。お心当たりがない場合は、このメールを破棄してください。",
  },
};

/** The code is in the text only: subjects end up in logs and notification previews. */
export function redemptionEmail(
  voucher: Voucher,
  redemption: { partner: string; amount: number; code: string },
  replyTo?: string,
): EmailMessage {
  const copy = REDEMPTION[voucher.locale];
  const { partner, amount, code } = redemption;
  const text = [
    ACCOUNT[voucher.locale].greeting,
    "",
    copy.intro(partner),
    "",
    `${copy.serial}: ${maskSerial(voucher.serial ?? "")}`,
    `${copy.amount}: ${usd(amount)}`,
    `${copy.code}: ${code}`,
    "",
    copy.effect(partner),
    copy.care,
    "",
    ...SIGNATURE[voucher.locale],
  ];
  return { to: [voucher.buyer.email], subject: copy.subject, text: text.join("\n"), replyTo };
}

/* Sent from the team panel. These are text only, like every email here. */

/** What the team typed, between the usual greeting and signature. */
export function teamEmail(
  to: string,
  locale: SupportedLocale,
  subject: string,
  message: string,
  replyTo: string,
): EmailMessage {
  const text = [ACCOUNT[locale].greeting, "", message, "", ...SIGNATURE[locale]];
  return { to: [to], subject, text: text.join("\n"), replyTo };
}

export type StayNotice = "confirmed" | "declined" | "cancelled" | "recorded";

interface StayCopy {
  checkIn: string;
  nights: string;
  serial: string;
  deducted: string;
  returned: string;
  balance: string;
  message: string;
  reply: string;
  /** Subject and first sentence of each notice. */
  notices: Record<StayNotice, [string, string]>;
}

const STAY: Record<SupportedLocale, StayCopy> = {
  en: {
    checkIn: "Check-in",
    nights: "Nights",
    serial: "Card number",
    deducted: "Amount deducted",
    returned: "Amount returned",
    balance: "Remaining balance",
    message: "Message from our team",
    reply: "If you have a question, simply reply to this email.",
    notices: {
      confirmed: [
        "Your stay is confirmed · Dune Prime",
        "Your stay below is confirmed. Its amount has been deducted from your stay card.",
      ],
      declined: [
        "We could not confirm your dates · Dune Prime",
        "We could not confirm the dates below. Nothing has been deducted for this request.",
      ],
      cancelled: [
        "Your stay has been cancelled · Dune Prime",
        "The confirmed stay below has been cancelled. Its amount is no longer deducted from your stay card.",
      ],
      recorded: [
        "A stay was added to your card · Dune Prime",
        "We have recorded the confirmed stay below on your stay card. Its amount has been deducted.",
      ],
    },
  },
  ko: {
    checkIn: "체크인",
    nights: "박수",
    serial: "카드 번호",
    deducted: "차감 금액",
    returned: "복원 금액",
    balance: "남은 잔액",
    message: "담당자 메시지",
    reply: "궁금하신 점은 이 메일에 회신해 주세요.",
    notices: {
      confirmed: [
        "숙박이 확정되었습니다 · Dune Prime",
        "아래 숙박이 확정되었습니다. 해당 금액은 숙박 카드에서 차감되었습니다.",
      ],
      declined: [
        "요청하신 날짜를 확정하지 못했습니다 · Dune Prime",
        "아래 날짜는 확정해 드리지 못했습니다. 이 요청으로 차감된 금액은 없습니다.",
      ],
      cancelled: [
        "숙박이 취소되었습니다 · Dune Prime",
        "확정되었던 아래 숙박이 취소되었습니다. 해당 금액은 더 이상 숙박 카드에서 차감되지 않습니다.",
      ],
      recorded: [
        "숙박 카드에 숙박이 등록되었습니다 · Dune Prime",
        "아래 확정 숙박을 숙박 카드에 등록했습니다. 해당 금액은 차감되었습니다.",
      ],
    },
  },
  th: {
    checkIn: "วันเช็กอิน",
    nights: "จำนวนคืน",
    serial: "หมายเลขบัตร",
    deducted: "ยอดที่หัก",
    returned: "ยอดที่คืนเข้าบัตร",
    balance: "ยอดคงเหลือ",
    message: "ข้อความจากทีมงาน",
    reply: "หากมีคำถาม สามารถตอบกลับอีเมลฉบับนี้ได้เลย",
    notices: {
      confirmed: [
        "ยืนยันการเข้าพักของคุณแล้ว · Dune Prime",
        "การเข้าพักด้านล่างได้รับการยืนยันแล้ว และหักยอดเงินจากบัตรเข้าพักของคุณแล้ว",
      ],
      declined: [
        "เราไม่สามารถยืนยันวันที่คุณขอได้ · Dune Prime",
        "เราไม่สามารถยืนยันวันเข้าพักด้านล่างได้ ไม่มีการหักยอดเงินสำหรับคำขอนี้",
      ],
      cancelled: [
        "การเข้าพักของคุณถูกยกเลิก · Dune Prime",
        "การเข้าพักด้านล่างที่ยืนยันไว้ถูกยกเลิกแล้ว ยอดดังกล่าวไม่ถูกหักจากบัตรเข้าพักของคุณอีกต่อไป",
      ],
      recorded: [
        "เพิ่มการเข้าพักในบัตรของคุณแล้ว · Dune Prime",
        "เราได้บันทึกการเข้าพักที่ยืนยันแล้วด้านล่างในบัตรเข้าพักของคุณ และหักยอดเงินแล้ว",
      ],
    },
  },
  zh: {
    checkIn: "入住日期",
    nights: "晚数",
    serial: "卡号",
    deducted: "扣除金额",
    returned: "返还金额",
    balance: "剩余余额",
    message: "团队留言",
    reply: "如有疑问，直接回复本邮件即可。",
    notices: {
      confirmed: ["您的住宿已确认 · Dune Prime", "以下住宿已确认，相应金额已从您的住宿卡中扣除。"],
      declined: [
        "未能确认您申请的日期 · Dune Prime",
        "我们未能确认以下日期。本次申请未扣除任何金额。",
      ],
      cancelled: [
        "您的住宿已取消 · Dune Prime",
        "以下已确认的住宿现已取消，相应金额不再从您的住宿卡中扣除。",
      ],
      recorded: [
        "您的住宿卡新增了一笔住宿 · Dune Prime",
        "我们已将以下已确认的住宿记录到您的住宿卡中，相应金额已扣除。",
      ],
    },
  },
  ja: {
    checkIn: "チェックイン",
    nights: "泊数",
    serial: "カード番号",
    deducted: "差引金額",
    returned: "返還金額",
    balance: "残高",
    message: "担当者からのメッセージ",
    reply: "ご不明な点がございましたら、このメールにそのままご返信ください。",
    notices: {
      confirmed: [
        "ご宿泊が確定しました · Dune Prime",
        "下記のご宿泊が確定しました。該当の金額は宿泊カードから差し引かれました。",
      ],
      declined: [
        "ご希望の日程を確定できませんでした · Dune Prime",
        "下記の日程は確定できませんでした。このリクエストで差し引かれた金額はありません。",
      ],
      cancelled: [
        "ご宿泊がキャンセルされました · Dune Prime",
        "確定していた下記のご宿泊はキャンセルされました。該当の金額の宿泊カードからの差し引きは取り消されました。",
      ],
      recorded: [
        "宿泊カードにご宿泊が登録されました · Dune Prime",
        "下記の確定したご宿泊を宿泊カードに登録しました。該当の金額は差し引かれました。",
      ],
    },
  },
};

/** Tells the guest what the team did with a stay, in the language they bought in. */
export function stayEmail(
  voucher: Voucher,
  notice: StayNotice,
  stay: { checkIn: string; nights: number; amount: number },
  message: string,
  replyTo: string,
): EmailMessage {
  const copy = STAY[voucher.locale];
  const [subject, intro] = copy.notices[notice];
  const text = [
    ACCOUNT[voucher.locale].greeting,
    "",
    intro,
    "",
    textFor(voucher.texts, voucher.locale).name,
    `${copy.serial}: ${voucher.serial}`,
    `${copy.checkIn}: ${stay.checkIn}`,
    `${copy.nights}: ${stay.nights}`,
    // A declined request cost nothing.
    ...(notice === "declined"
      ? []
      : [`${notice === "cancelled" ? copy.returned : copy.deducted}: ${usd(stay.amount)}`]),
    `${copy.balance}: ${usd(balanceOf(voucher))}`,
    "",
    ...(message ? [`${copy.message}:`, message, ""] : []),
    copy.reply,
    "",
    ...SIGNATURE[voucher.locale],
  ];
  return { to: [voucher.buyer.email], subject, text: text.join("\n"), replyTo };
}
