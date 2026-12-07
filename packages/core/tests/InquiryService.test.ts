import { describe, expect, it } from "vitest";

import { inquirySubmissionSchema } from "../src/domain/inquiry";
import {
  FakeGuard,
  FakeMailer,
  FakeRepository,
  silentLogger,
  websitePayload,
} from "../src/testing/fakes";
import { InquiryService } from "../src/services/InquiryService";

const NOW = new Date("2026-11-16T10:00:00.000Z");

function setup(options: { allow?: boolean } = {}) {
  const repository = new FakeRepository();
  const mailer = new FakeMailer();
  const service = new InquiryService({
    repository,
    mailer,
    spamGuard: new FakeGuard(options.allow ?? true),
    owners: {
      investor: { name: "Investor desk", email: "invest@dunepr.com" },
      default: { name: "Front desk" },
    },
    logger: silentLogger,
    now: () => NOW,
    newId: () => "inq-1",
  });
  return { repository, mailer, service };
}

const parse = (overrides = {}) => inquirySubmissionSchema.parse(websitePayload(overrides));

describe("inquiry schema", () => {
  it("accepts the website payload and normalises it", () => {
    const data = parse();
    expect(data.name).toBe("Sara Kim");
    expect(data.email).toBe("sara@example.com");
  });

  it("rejects missing name, bad email, unknown type and missing consent time", () => {
    const result = inquirySubmissionSchema.safeParse(
      websitePayload({ name: " ", email: "nope", type: "hacker", consentAt: undefined }),
    );
    expect(result.success).toBe(false);
    const fields = result.error!.issues.map((i) => i.path.join("."));
    expect(fields).toEqual(expect.arrayContaining(["name", "email", "type", "consentAt"]));
  });

  it("caps message length", () => {
    expect(
      inquirySubmissionSchema.safeParse(websitePayload({ message: "x".repeat(4001) })).success,
    ).toBe(false);
  });
});

describe("InquiryService", () => {
  it("stores the inquiry, assigns the owner and emails only the visitor", async () => {
    const { service, repository, mailer } = setup();
    const result = await service.submit(parse());

    expect(result).toEqual({ ok: true, id: "inq-1" });
    const record = repository.rows[0]!;
    expect(record).toMatchObject({
      status: "New",
      locale: "ko",
      receivedAt: NOW.toISOString(),
      owner: { name: "Investor desk" },
    });

    const autoReply = mailer.sent.find((m) => m.to[0] === "sara@example.com");
    expect(autoReply?.subject).toContain("문의가 접수되었습니다");
    expect(autoReply?.replyTo).toBe("invest@dunepr.com");
    // Nothing typed into the form is repeated to the address.
    expect(autoReply?.text).not.toContain("Sara");

    // The team reads new inquiries in the admin panel; nothing is emailed to them.
    expect(mailer.sent.map((m) => m.to)).toEqual([["sara@example.com"]]);
  });

  it("replies in Thai to inquiries from the Thai site", async () => {
    const { service, mailer } = setup();
    await service.submit(parse({ locale: "th" }));

    const autoReply = mailer.sent.find((m) => m.to[0] === "sara@example.com");
    expect(autoReply?.subject).toContain("เราได้รับข้อความของคุณแล้ว");
    expect(autoReply?.text).toContain("https://dunepr.com/th/");
  });

  it.each([
    ["zh", "我们已收到您的留言"],
    ["ja", "お問い合わせを受け付けました"],
  ])("replies to inquiries from the %s site in that language", async (locale, subject) => {
    const { service, mailer } = setup();
    await service.submit(parse({ locale }));

    const autoReply = mailer.sent.find((m) => m.to[0] === "sara@example.com");
    expect(autoReply?.subject).toContain(subject);
    expect(autoReply?.text).toContain(`https://dunepr.com/${locale}/`);
  });

  it("falls back to the default owner", async () => {
    const { service, repository } = setup();
    await service.submit(parse({ type: "owner" }));
    expect(repository.rows[0]!.owner.name).toBe("Front desk");
  });

  it("rejects spam before storing anything", async () => {
    const { service, repository, mailer } = setup({ allow: false });
    expect(await service.submit(parse())).toEqual({ ok: false, reason: "spam" });
    expect(repository.rows).toHaveLength(0);
    expect(mailer.sent).toHaveLength(0);
  });

  it("reports failure when the inquiry cannot be stored, and sends nothing", async () => {
    const { service, repository, mailer } = setup();
    repository.failNextSave = true;
    expect(await service.submit(parse())).toEqual({ ok: false, reason: "storage_failed" });
    expect(mailer.sent).toHaveLength(0);
  });

  it("still succeeds when email delivery fails (the inquiry is already stored)", async () => {
    const { service, repository, mailer } = setup();
    mailer.fail = true;
    expect((await service.submit(parse())).ok).toBe(true);
    expect(repository.rows).toHaveLength(1);
  });
});
