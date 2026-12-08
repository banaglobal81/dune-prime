import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config";

describe("loadConfig", () => {
  it("treats empty variables as unset and falls back to logging adapters", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      SMTP_PORT: "",
      INQUIRY_OWNERS: "",
      DATABASE_URL: "postgres://localhost/dune",
      RESEND_API_KEY: " ",
    });
    expect(config.mail.resendApiKey).toBeUndefined();
    expect(config.owners).toEqual({});
  });

  it("parses owners and the database URL", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      INQUIRY_OWNERS: '{"investor":{"name":"Investor desk","email":"invest@dunepr.com"}}',
      DATABASE_URL: "postgres://localhost/dune",
    });
    expect(config.owners.investor?.name).toBe("Investor desk");
    expect(config.databaseUrl).toBe("postgres://localhost/dune");
  });

  it("reads partner keys and never repeats a bad one", () => {
    const key = "k".repeat(32);
    const config = loadConfig({ PARTNER_API_KEYS: `Partner One:${key}, two:${key}x:y` });
    expect(config.partnerKeys).toEqual([
      { name: "Partner One", key },
      { name: "two", key: `${key}x:y` },
    ]);
    expect(loadConfig({}).partnerKeys).toEqual([]);
    const secret = "s".repeat(31);
    for (const bad of [`a:${secret}`, key, `a:${key},b:${key}`, `<a>:${key}`]) {
      const load = () => loadConfig({ PARTNER_API_KEYS: bad });
      expect(load).toThrow(/PARTNER_API_KEYS/);
      expect(load).not.toThrow(secret);
    }
  });

  it("refuses to run in production without a database", () => {
    expect(() => loadConfig({ NODE_ENV: "production", DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
    expect(loadConfig({ NODE_ENV: "development" }).databaseUrl).toBeUndefined();
  });

  it("rejects invalid owners JSON with a clear message", () => {
    expect(() => loadConfig({ INQUIRY_OWNERS: "{not json" })).toThrow(/INQUIRY_OWNERS/);
  });
});
