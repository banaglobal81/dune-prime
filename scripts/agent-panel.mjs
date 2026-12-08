// Reads team panel pages as the agent account. Credentials come from the git-ignored apps/admin/.env.
// Usage: node --env-file=apps/admin/.env scripts/agent-panel.mjs [/path ...]
// It signs in, sends GET requests only, and prints each page as text. It never prints the
// credentials or the session cookie. Pages may hold personal data: do not save them in the repo.

const base = process.env.AGENT_PANEL_URL ?? "https://admin.dunepr.com";
const { AGENT_ADMIN_EMAIL: email, AGENT_ADMIN_PASSWORD: password } = process.env;
if (!email || !password) throw new Error("AGENT_ADMIN_EMAIL and AGENT_ADMIN_PASSWORD are not set");

const decode = (text) =>
  text
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

// The sign-in form works without JavaScript: send its hidden fields back with the credentials.
const loginPage = await (await fetch(`${base}/login`)).text();
const form = new FormData();
for (const [input] of loginPage.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
  const name = /name="([^"]*)"/.exec(input)?.[1];
  if (name) form.set(decode(name), decode(/value="([^"]*)"/.exec(input)?.[1] ?? ""));
}
form.set("email", email);
form.set("password", password);

const answer = await fetch(`${base}/login`, {
  method: "POST",
  body: form,
  headers: { Origin: base },
  redirect: "manual",
});
const cookie = answer.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .find((value) => value.includes("dp_admin="));
if (!cookie) throw new Error(`Sign-in failed (HTTP ${answer.status})`);

for (const path of process.argv.slice(2).length ? process.argv.slice(2) : ["/"]) {
  const response = await fetch(new URL(path, base), {
    headers: { Cookie: cookie },
    redirect: "manual",
  });
  const html = await response.text();
  const text = decode(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/g, "")
      .replace(/<\/(tr|p|h\d|li|div|section|form)>/g, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  const shown = text.replaceAll(email, "(agent account)"); // the panel's header shows it
  console.log(`## ${path} (HTTP ${response.status})\n${shown}\n`);
}
