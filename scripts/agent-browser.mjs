// Drives the team panel in a browser as the agent account. Credentials come from the git-ignored
// apps/admin/.env and are never printed.
// Usage: node --env-file=apps/admin/.env scripts/agent-browser.mjs [--write] steps.mjs
// The steps file exports `default async ({ page, base }) => {}` (Playwright page, signed in).
// Without --write only reading is possible. --write needs the owner's approval for that change.
// Nothing is ever sent from a refund page. These blocks catch mistakes; steps must not go around
// them. Keep steps files and screenshots outside the repo: pages hold personal data, and the
// header shows the account's email, so do not print or share it.

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const write = args.includes("--write");
const file = args.find((arg) => arg !== "--write");
if (!file) throw new Error("Give a steps file");

const base = process.env.AGENT_PANEL_URL ?? "https://admin.dunepr.com";
const { AGENT_ADMIN_EMAIL: email, AGENT_ADMIN_PASSWORD: password } = process.env;
if (!email || !password) throw new Error("AGENT_ADMIN_EMAIL and AGENT_ADMIN_PASSWORD are not set");
delete process.env.AGENT_ADMIN_EMAIL;
delete process.env.AGENT_ADMIN_PASSWORD;

const { default: steps } = await import(pathToFileURL(resolve(file)));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ baseURL: base, serviceWorkers: "block" });
  let ownPath = "/login"; // signing in and out send a form too, each to its own page
  await context.route("**/*", (route) => {
    const request = route.request();
    if (["GET", "HEAD"].includes(request.method())) return route.continue();
    const { pathname } = new URL(request.url());
    if (!pathname.includes("/refund") && (write || pathname === ownPath)) return route.continue();
    if (pathname.startsWith("/cdn-cgi/")) return route.abort(); // Cloudflare's own statistics
    console.error(`Blocked: ${request.method()} ${pathname}`);
    process.exitCode = 1;
    return route.abort();
  });
  const page = await context.newPage();

  try {
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => url.pathname !== "/login");
  } catch {
    // Playwright's own message can quote what was typed.
    throw new Error("Sign-in failed");
  }
  ownPath = null;

  try {
    await steps({ page, base });
  } finally {
    try {
      await page.close(); // drops whatever the steps left unsent
      ownPath = "/account";
      const last = await context.newPage();
      await last.goto("/account");
      await last.waitForLoadState("networkidle");
      await last.click("button.quiet");
      await last.waitForURL((url) => url.pathname === "/login");
    } catch {
      console.error("Sign-out failed");
    }
  }
} finally {
  await browser.close();
}
