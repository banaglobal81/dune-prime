import { describe, expect, it } from "vitest";

import { addDays, addMonths, monthGrid, stayBetween } from "../src/lib/stay-calendar";

describe("booking calendar", () => {
  const nights = {
    "2026-12-30": 10_000,
    "2026-12-31": 12_000,
    "2027-01-01": null,
    "2027-01-02": 10_000,
  };

  it("adds up the nights, leaving out the check-out day even when it is taken", () => {
    expect(stayBetween(nights, "2026-12-30", "2027-01-01", 30)).toEqual({
      count: 2,
      total: 22_000,
    });
  });

  it("refuses a taken night, an empty stay and one that is too long", () => {
    expect(stayBetween(nights, "2026-12-31", "2027-01-03", 30)).toBeNull();
    expect(stayBetween(nights, "2026-12-30", "2026-12-30", 30)).toBeNull();
    expect(stayBetween(nights, "2026-12-30", "2027-01-01", 1)).toBeNull();
  });

  it("crosses months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    const grid = monthGrid("2027-02");
    expect(grid.offset).toBe(1);
    expect(grid.days).toHaveLength(28);
  });
});
