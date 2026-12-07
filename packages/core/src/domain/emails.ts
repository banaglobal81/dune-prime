import type { InquiryRecord, SupportedLocale } from "./inquiry";
import type { EmailMessage } from "../ports";

/**
 * Email copy. The auto-reply follows the site's tone and legal line: no figures and
 * no promises; a person replies, usually the same day.
 */

const AUTO_REPLY: Record<SupportedLocale, { subject: string; body: (name: string) => string }> = {
  en: {
    subject: "We have your message · Dune Prime",
    body: (name) =>
      [
        `Dear ${name},`,
        "",
        "Thank you for writing to Dune Prime Holiday Homes. We have your inquiry, and a member of our team will reply personally, usually within the same day (9:00 to 21:00, Gulf Standard Time).",
        "",
        "If you would like to add anything, simply reply to this email.",
        "",
        "Kind regards,",
        "Dune Prime Holiday Homes L.L.C.",
        "DET Licence 1657365 · Dubai, United Arab Emirates",
        "https://dunepr.com",
      ].join("\n"),
  },
  ko: {
    subject: "문의가 접수되었습니다 · Dune Prime",
    body: (name) =>
      [
        `${name}님, 안녕하세요.`,
        "",
        "Dune Prime Holiday Homes에 문의해 주셔서 감사합니다. 문의 내용을 잘 받았으며, 담당자가 대부분 당일에 직접 답변드립니다(두바이 시간 오전 9시~오후 9시).",
        "",
        "추가로 전하실 내용이 있으면 이 메일에 회신해 주세요.",
        "",
        "감사합니다.",
        "Dune Prime Holiday Homes L.L.C.",
        "DET 상업 라이선스 1657365 · 두바이, 아랍에미리트",
        "https://dunepr.com/ko/",
      ].join("\n"),
  },
  th: {
    subject: "เราได้รับข้อความของคุณแล้ว · Dune Prime",
    body: (name) =>
      [
        `เรียน คุณ${name}`,
        "",
        "ขอบคุณที่ติดต่อ Dune Prime Holiday Homes เราได้รับข้อความของคุณแล้ว และเจ้าหน้าที่จะตอบกลับด้วยตนเอง โดยปกติภายในวันเดียวกัน (เวลา 9:00 ถึง 21:00 น. ตามเวลาดูไบ)",
        "",
        "หากต้องการแจ้งข้อมูลเพิ่มเติม สามารถตอบกลับอีเมลฉบับนี้ได้เลย",
        "",
        "ขอแสดงความนับถือ",
        "Dune Prime Holiday Homes L.L.C.",
        "ใบอนุญาต DET เลขที่ 1657365 · ดูไบ สหรัฐอาหรับเอมิเรตส์",
        "https://dunepr.com/th/",
      ].join("\n"),
  },
  zh: {
    subject: "我们已收到您的留言 · Dune Prime",
    body: (name) =>
      [
        `${name}，您好：`,
        "",
        "感谢您联系 Dune Prime Holiday Homes。我们已收到您的咨询，团队成员将亲自回复您，通常在当天内（迪拜时间 9:00 至 21:00）。",
        "",
        "如需补充任何内容，直接回复本邮件即可。",
        "",
        "此致",
        "Dune Prime Holiday Homes L.L.C.",
        "DET 许可证号 1657365 · 阿拉伯联合酋长国迪拜",
        "https://dunepr.com/zh/",
      ].join("\n"),
  },
  ja: {
    subject: "お問い合わせを受け付けました · Dune Prime",
    body: (name) =>
      [
        `${name} 様`,
        "",
        "Dune Prime Holiday Homes へのお問い合わせ、ありがとうございます。内容を受け付けました。担当者より直接ご返信いたします。通常は当日中（ドバイ時間 9:00〜21:00）にお返事します。",
        "",
        "追加のご連絡がございましたら、このメールにそのままご返信ください。",
        "",
        "よろしくお願いいたします。",
        "Dune Prime Holiday Homes L.L.C.",
        "DET ライセンス 1657365 · アラブ首長国連邦ドバイ",
        "https://dunepr.com/ja/",
      ].join("\n"),
  },
};

export function autoReplyEmail(record: InquiryRecord, replyTo?: string): EmailMessage {
  const copy = AUTO_REPLY[record.locale];
  return {
    to: [record.email],
    subject: copy.subject,
    text: copy.body(record.name),
    replyTo: record.owner.email ?? replyTo,
  };
}

/*
 * Account emails. They go to whatever address was typed into a form, so they contain nothing else
 * that was typed (not even the name): nobody can use them to send their own words.
 */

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
