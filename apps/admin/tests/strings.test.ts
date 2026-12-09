import { describe, expect, it } from "vitest";

import { strings } from "../src/lib/strings";

describe("partner strings", () => {
  it("has a message for every error the partner actions can return", () => {
    for (const code of ["invalid", "name_taken", "not_found"]) {
      expect(strings.partners.errors).toHaveProperty(code);
    }
  });

  it("warns that the key is shown once and the old key stops", () => {
    expect(strings.partners.key.warning).toContain("다시 볼 수 없습니다");
    expect(strings.partners.rotate.warning).toContain("몇 초");
    expect(strings.partners.suspend.warning).toContain("몇 초 안에");
  });
});
