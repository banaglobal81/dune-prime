import { JWT } from "google-auth-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { silentLogger } from "../test/fakes.js";
import { GoogleSheetsInquiryRepository } from "./sheets.js";

const config = {
  sheetId: "sheet",
  tab: "Inquiries",
  clientEmail: "svc@project.iam.gserviceaccount.com",
  privateKey: "unused",
};

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const failure = (status: number) =>
  new Response(JSON.stringify({ error: { code: status, status: "INTERNAL" } }), { status });

describe("GoogleSheetsInquiryRepository retries", () => {
  const fetchMock = vi.fn<typeof fetch>();
  /** No waiting between attempts in tests. */
  const repository = () => new GoogleSheetsInquiryRepository(config, silentLogger, [0, 0]);

  beforeEach(() => {
    // `as never`: getAccessToken is overloaded and the spy is typed after its callback form.
    vi.spyOn(JWT.prototype, "getAccessToken").mockResolvedValue({ token: "token" } as never);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("retries a 500 from Google and returns the later answer", async () => {
    fetchMock.mockResolvedValueOnce(failure(500)).mockResolvedValueOnce(ok({ values: [] }));

    await expect(repository().findOverdue(new Date())).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries a rate limit (429)", async () => {
    fetchMock.mockResolvedValueOnce(failure(429)).mockResolvedValueOnce(ok({ values: [] }));

    await expect(repository().findOverdue(new Date())).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after three attempts and reports the last error", async () => {
    fetchMock.mockImplementation(async () => failure(503));

    await expect(repository().findOverdue(new Date())).rejects.toThrow("Google Sheets 503");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry an error that will not go away (403)", async () => {
    fetchMock.mockResolvedValueOnce(failure(403));

    await expect(repository().findOverdue(new Date())).rejects.toThrow("Google Sheets 403");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a dropped connection on a read", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(ok({ values: [] }));

    await expect(repository().findOverdue(new Date())).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries the append when Google answers 500", async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ values: [["Date"]] })) // header check
      .mockResolvedValueOnce(failure(500))
      .mockResolvedValueOnce(ok({}));

    await expect(repository().save(record)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not repeat the append when the connection drops, to avoid a duplicate row", async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ values: [["Date"]] })) // header check
      .mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(repository().save(record)).rejects.toThrow("fetch failed");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

const record = {
  id: "id-1",
  receivedAt: "2026-11-28T00:00:00.000Z",
  name: "Test Person",
  email: "person@example.com",
  type: "investor",
  phone: "",
  message: "Hello",
  locale: "en",
  consentAt: "2026-11-28T00:00:00.000Z",
  source: { page: "/", referrer: "", utm: {} },
  status: "New",
  owner: { name: "Dune Prime team" },
} as const;
