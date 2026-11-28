import { describe, expect, it } from "vitest";
import { certificateState, defaultExpiry, epcMeetsMinimum } from "@/lib/domain/certificates";
import { assessCompliance, type ComplianceInput } from "@/lib/domain/compliance";
import { REGIONS } from "@/lib/domain/regions";
import { registrationChecklist } from "@/lib/domain/registration";

const landlord = {
  full_name: "Carol Smith",
  email: "carol@example.com",
  phone: "07000000000",
  correspondence_address: "1 Road, Town",
  is_company: false,
  company_number: null,
};
const property = {
  address_line1: "1 High Street",
  town: "Birmingham",
  postcode: "B1 1AA",
  property_type: "Flat",
  bedrooms: 2,
  is_hmo: false,
  has_gas: true,
  tenancy_type: "Assured periodic tenancy",
  tenancy_start: "2026-01-01",
};

function input(overrides: Partial<ComplianceInput> = {}): ComplianceInput {
  return {
    landlord,
    property,
    registrationStatus: "registered",
    region: REGIONS[0],
    today: "2027-01-10",
    certificates: [
      { type: "gas_safety", status: "confirmed", expires_on: "2027-09-01" },
      { type: "eicr", status: "confirmed", expires_on: "2030-01-01" },
      { type: "epc", status: "confirmed", expires_on: "2033-01-01", epc_rating: "C" },
    ],
    ...overrides,
  };
}

describe("certificates", () => {
  it("defaults expiry from the issue date", () => {
    expect(defaultExpiry("gas_safety", "2026-03-31")).toBe("2027-03-31");
    expect(defaultExpiry("eicr", "2026-03-31")).toBe("2031-03-31");
    expect(defaultExpiry("epc", "2026-03-31")).toBe("2036-03-31");
    expect(defaultExpiry("other", "2026-03-31")).toBeNull();
    expect(defaultExpiry("epc", null)).toBeNull();
  });

  it("classifies expiry", () => {
    expect(certificateState(null, "2027-01-01")).toBe("missing");
    expect(certificateState("2026-12-31", "2027-01-01")).toBe("expired");
    expect(certificateState("2027-01-31", "2027-01-01")).toBe("expiring");
    expect(certificateState("2027-02-01", "2027-01-01")).toBe("valid");
  });

  it("checks the EPC minimum band", () => {
    expect(epcMeetsMinimum("E")).toBe(true);
    expect(epcMeetsMinimum("f")).toBe(false);
    expect(epcMeetsMinimum(null)).toBeNull();
  });
});

describe("registration checklist", () => {
  it("asks for a company number only for companies", () => {
    expect(registrationChecklist({ landlord, property }).some((i) => i.key === "company_number")).toBe(false);
    const company = registrationChecklist({ landlord: { ...landlord, is_company: true }, property });
    expect(company.find((i) => i.key === "company_number")?.done).toBe(false);
  });

  it("treats blank strings as missing", () => {
    const items = registrationChecklist({ landlord: { ...landlord, phone: "  " }, property });
    expect(items.find((i) => i.key === "phone")?.done).toBe(false);
  });
});

describe("assessCompliance", () => {
  it("scores a fully compliant property at 100", () => {
    const r = assessCompliance(input());
    expect(r).toMatchObject({ score: 100, level: "compliant", registration: "registered", issues: [] });
  });

  it("flags an expired gas certificate as at risk", () => {
    const r = assessCompliance(
      input({
        certificates: [{ type: "gas_safety", status: "confirmed", expires_on: "2027-01-01" }, ...input().certificates.slice(1)],
      }),
    );
    expect(r.level).toBe("at_risk");
    expect(r.certificates.gas_safety).toBe("expired");
    expect(r.score).toBe(80);
  });

  it("does not require gas safety without a gas supply", () => {
    const r = assessCompliance(input({ property: { ...property, has_gas: false }, certificates: input().certificates.slice(1) }));
    expect(r.score).toBe(100);
    expect(r.certificates.gas_safety).toBeUndefined();
  });

  it("uses the newest certificate of each type", () => {
    const r = assessCompliance(
      input({
        certificates: [
          { type: "gas_safety", status: "confirmed", expires_on: "2026-06-01" },
          { type: "gas_safety", status: "confirmed", expires_on: "2027-09-01" },
          ...input().certificates.slice(1),
        ],
      }),
    );
    expect(r.certificates.gas_safety).toBe("valid");
  });

  it("ignores certificates a person has not confirmed", () => {
    // An expired confirmed gas certificate, plus AI suggestions claiming a
    // valid one. Only the confirmed one may count.
    const r = assessCompliance(
      input({
        certificates: [
          { type: "gas_safety", status: "confirmed", expires_on: "2027-01-01" },
          { type: "gas_safety", status: "pending_review", expires_on: "2027-12-01" },
          { type: "gas_safety", status: "rejected", expires_on: "2028-01-01" },
          ...input().certificates.slice(1),
        ],
      }),
    );
    expect(r.certificates.gas_safety).toBe("expired");
    expect(r.level).toBe("at_risk");
  });

  it("treats a property with only unconfirmed certificates as missing them", () => {
    const pending = input().certificates.map((c) => ({ ...c, status: "pending_review" as const }));
    const r = assessCompliance(input({ certificates: pending }));
    expect(r.certificates).toEqual({ gas_safety: "missing", eicr: "missing", epc: "missing" });
    expect(r.score).toBe(40);
  });

  it("warns about an open registration window and partial credit when ready", () => {
    const r = assessCompliance(input({ registrationStatus: "in_progress", today: "2027-03-01" }));
    expect(r.registration).toBe("ready");
    expect(r.score).toBe(80);
    expect(r.issues[0]).toEqual({ severity: "high", message: "Register within 13 days" });
  });

  it("marks an overdue unregistered property at risk", () => {
    const r = assessCompliance(
      input({ registrationStatus: "not_started", today: "2027-04-01", landlord: { ...landlord, phone: null } }),
    );
    expect(r.level).toBe("at_risk");
    expect(r.registration).toBe("incomplete");
    expect(r.issues.map((i) => i.message)).toContain("Registration deadline passed 18 days ago");
  });

  it("flags an EPC below band E", () => {
    const certs = input().certificates.map((c) => (c.type === "epc" ? { ...c, epc_rating: "F" } : c));
    expect(assessCompliance(input({ certificates: certs })).level).toBe("at_risk");
  });
});
