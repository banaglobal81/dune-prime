import { describe, expect, it } from "vitest";

import { loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("treats empty variables as unset and falls back to logging adapters", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      SMTP_PORT: "",
      INQUIRY_OWNERS: "",
      DATABASE_URL: "postgres://localhost/dune",
      RESEND_API_KEY: " ",
      ALLOWED_ORIGINS: "",
    });
    expect(config.mail.resendApiKey).toBeUndefined();
    expect(config.owners).toEqual({});
    expect(config.allowedOrigins).toEqual(["https://www.dunepr.com", "https://dunepr.com"]);
  });

  it("parses owners, lists and the database URL", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      ALLOWED_ORIGINS: "https://www.dunepr.com, https://x.up.railway.app",
      TEAM_ALERT_EMAILS: "a@dunepr.com,b@dunepr.com",
      INQUIRY_OWNERS: '{"investor":{"name":"Investor desk","email":"invest@dunepr.com"}}',
      DATABASE_URL: "postgres://localhost/dune",
    });
    expect(config.allowedOrigins).toEqual(["https://www.dunepr.com", "https://x.up.railway.app"]);
    expect(config.team.emails).toEqual(["a@dunepr.com", "b@dunepr.com"]);
    expect(config.owners.investor?.name).toBe("Investor desk");
    expect(config.databaseUrl).toBe("postgres://localhost/dune");
  });

  it("refuses to run in production without a database", () => {
    expect(() => loadConfig({ NODE_ENV: "production", DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
    expect(loadConfig({ NODE_ENV: "development" }).databaseUrl).toBeUndefined();
  });

  it("rejects invalid owners JSON with a clear message", () => {
    expect(() => loadConfig({ INQUIRY_OWNERS: "{not json" })).toThrow(/INQUIRY_OWNERS/);
  });
});
