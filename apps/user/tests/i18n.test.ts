import { afterEach, describe, expect, it, vi } from "vitest";

import { autoSelectLanguage } from "../src/lib/i18n/auto-select";
import { CATALOGS } from "../src/lib/i18n/catalogs";
import { en } from "../src/lib/i18n/en";
import { LOCALE_COOKIE, localeCookie } from "../src/lib/i18n/locale";
import { LANGUAGES } from "../src/lib/languages";

/** Every path to a leaf of a catalog ("nav.home", "faq.items.0.q"), with the leaf's kind. */
function shape(value: unknown, path = ""): string[] {
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => shape(v, path ? `${path}.${k}` : k));
  }
  return [`${path}:${typeof value}`];
}

function leaves(value: unknown, path = ""): [string, unknown][] {
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  }
  return [[path, value]];
}

describe("language catalogs", () => {
  it("offers a catalog for every listed language", () => {
    for (const l of LANGUAGES) expect(CATALOGS[l.code], l.code).toBeDefined();
  });

  it.each(Object.entries(CATALOGS))("%s has exactly the English keys and kinds", (_code, c) => {
    expect(shape(c)).toEqual(shape(en));
  });

  it.each(Object.entries(CATALOGS))("%s has no text missing that English has", (code, catalog) => {
    const english = new Map(leaves(en));
    for (const [path, value] of leaves(catalog)) {
      if (typeof value !== "string" || english.get(path) === "") continue;
      expect(value.trim(), `${code} ${path}`).not.toBe("");
    }
  });
});

describe("language choice on the English pages", () => {
  const codes = LANGUAGES.map((l) => l.code);

  function visit(cookie: string, languages: string[], search = "") {
    const replace = vi.fn();
    const stored = new Map<string, string>();
    vi.stubGlobal("document", { cookie, referrer: "https://example.com/" });
    vi.stubGlobal("navigator", { languages });
    vi.stubGlobal("location", { pathname: "/story/", search, hash: "#top", replace });
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    autoSelectLanguage(codes, "en", LOCALE_COOKIE, "first-touch");
    return { replace, stored };
  }

  afterEach(() => vi.unstubAllGlobals());

  it("prefers the cookie over the browser", () => {
    const { replace } = visit(`a=1; ${LOCALE_COOKIE}=ja`, ["ko-KR"]);
    expect(replace).toHaveBeenCalledWith("/ja/story/#top");
  });

  it("uses the first supported browser language", () => {
    const { replace } = visit("", ["de-DE", "zh-CN", "ko"]);
    expect(replace).toHaveBeenCalledWith("/zh/story/#top");
  });

  it("stays on English for an English choice or an unsupported browser", () => {
    expect(visit(`${LOCALE_COOKIE}=en`, ["ko"]).replace).not.toHaveBeenCalled();
    expect(visit("", ["en-US", "ko"]).replace).not.toHaveBeenCalled();
    expect(visit("", ["fr-FR"]).replace).not.toHaveBeenCalled();
  });

  it("keeps the query string and the original referrer", () => {
    const { replace, stored } = visit("", ["th"], "?utm_source=line");
    expect(replace).toHaveBeenCalledWith("/th/story/?utm_source=line#top");
    expect(JSON.parse(stored.get("first-touch")!)).toEqual({
      referrer: "https://example.com/",
      utm: { source: "line" },
    });
  });

  it("writes a long-lived, site-wide, same-site cookie", () => {
    const cookie = localeCookie("th");
    expect(cookie).toMatch(/^duneprime_locale=th;/);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("SameSite=Lax");
  });
});
