import { describe, expect, it } from "vitest";
import { csvField, quarterCsv } from "@/lib/domain/csv";
import { formatPence, parseAmountToPence, parseQuarterLabel, taxQuarterFor, taxYearStart } from "@/lib/domain/tax";

describe("tax quarters", () => {
  it("starts the tax year on 6 April", () => {
    expect(taxYearStart("2027-04-05")).toBe(2026);
    expect(taxYearStart("2027-04-06")).toBe(2027);
  });

  it("assigns the standard MTD quarters", () => {
    expect(taxQuarterFor("2027-04-06")).toEqual({ label: "2027-28 Q1", start: "2027-04-06", end: "2027-07-05" });
    expect(taxQuarterFor("2027-07-05").label).toBe("2027-28 Q1");
    expect(taxQuarterFor("2027-07-06").label).toBe("2027-28 Q2");
    expect(taxQuarterFor("2028-01-05")).toEqual({ label: "2027-28 Q3", start: "2027-10-06", end: "2028-01-05" });
    expect(taxQuarterFor("2028-04-05")).toEqual({ label: "2027-28 Q4", start: "2028-01-06", end: "2028-04-05" });
    expect(taxQuarterFor("2099-12-31").label).toBe("2099-00 Q3");
  });

  it("round-trips quarter labels", () => {
    expect(parseQuarterLabel("2027-28 Q2")).toEqual(taxQuarterFor("2027-08-01"));
    expect(parseQuarterLabel("2027-29 Q2")).toBeNull();
    expect(parseQuarterLabel("garbage")).toBeNull();
  });
});

describe("amounts", () => {
  it("parses pounds into pence", () => {
    expect(parseAmountToPence("12.5")).toBe(1250);
    expect(parseAmountToPence("£1,200.99")).toBe(120099);
    expect(parseAmountToPence("0")).toBeNull();
    expect(parseAmountToPence("12.345")).toBeNull();
    expect(parseAmountToPence("-5")).toBeNull();
  });

  it("formats pence", () => {
    expect(formatPence(120099)).toBe("£1,200.99");
  });
});

describe("csv", () => {
  it("quotes and defuses formulas", () => {
    expect(csvField('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvField(-5)).toBe("-5");
    expect(csvField(null)).toBe("");
  });

  it("writes rows then totals", () => {
    const csv = quarterCsv([
      { occurred_on: "2027-05-01", kind: "income", category: "periodAmount", description: "May rent", amount_pence: 95000, property: "1 High St", tax_quarter: "2027-28 Q1" },
      { occurred_on: "2027-04-10", kind: "expense", category: "repairsAndMaintenance", description: "Boiler", amount_pence: 12050, property: "1 High St", tax_quarter: "2027-28 Q1" },
      { occurred_on: "2027-06-01", kind: "income", category: "periodAmount", description: "June rent", amount_pence: 95000, property: "1 High St", tax_quarter: "2027-28 Q1" },
    ]);
    const lines = csv.trim().split("\r\n");
    expect(lines[1]).toContain("2027-04-10");
    expect(lines).toContain("income,periodAmount,Rent received,1900.00");
    expect(lines).toContain("expense,repairsAndMaintenance,Repairs and maintenance,120.50");
  });
});
