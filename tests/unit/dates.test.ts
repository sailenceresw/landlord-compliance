import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysBetween, isIsoDate, todayInLondon } from "@/lib/domain/dates";

describe("dates", () => {
  it("validates real calendar dates only", () => {
    expect(isIsoDate("2027-02-28")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("27-02-2027")).toBe(false);
  });

  it("clamps month arithmetic to the end of the month", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-03-15", 12)).toBe("2028-03-15");
    expect(addMonths("2024-02-29", 12)).toBe("2025-02-28");
  });

  it("counts days across the clocks changing", () => {
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
    expect(addDays("2027-10-30", 2)).toBe("2027-11-01");
    expect(daysBetween("2027-01-10", "2027-01-01")).toBe(-9);
  });

  it("uses London time for today", () => {
    // 23:30 UTC on 30 June is 00:30 BST on 1 July.
    expect(todayInLondon(new Date("2027-06-30T23:30:00Z"))).toBe("2027-07-01");
    expect(todayInLondon(new Date("2027-12-31T23:30:00Z"))).toBe("2027-12-31");
  });
});
