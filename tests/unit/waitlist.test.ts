import { describe, expect, it } from "vitest";
import { HONEYPOT_FIELD, parseWaitlist } from "@/lib/domain/waitlist";

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

const valid = { name: " Pat Agent ", email: " Pat@Lettings.Example ", role: "agent" };

describe("parseWaitlist", () => {
  it("accepts a minimal sign-up and normalises it", () => {
    expect(parseWaitlist(form(valid))).toEqual({
      kind: "ok",
      entry: {
        name: "Pat Agent",
        email: "pat@lettings.example",
        role: "agent",
        organisation: null,
        portfolio_size: null,
        wants_pilot: false,
        note: null,
      },
    });
  });

  it("reads the optional fields", () => {
    const r = parseWaitlist(
      form({ ...valid, organisation: "Pat Lettings", portfolio_size: "120", wants_pilot: "on", note: "West Midlands" }),
    );
    expect(r).toMatchObject({
      kind: "ok",
      entry: { organisation: "Pat Lettings", portfolio_size: 120, wants_pilot: true, note: "West Midlands" },
    });
  });

  it("treats a filled honeypot as a bot", () => {
    expect(parseWaitlist(form({ ...valid, [HONEYPOT_FIELD]: "anything" }))).toEqual({ kind: "bot" });
  });

  it("does not use a field name browsers autofill for the honeypot", () => {
    expect(HONEYPOT_FIELD).not.toMatch(/web|url|site|company|name|email|phone|address/i);
    // A browser autofilling a "website" field must not drop a real person.
    expect(parseWaitlist(form({ ...valid, website: "https://pat.example" })).kind).toBe("ok");
  });

  it("returns what was typed so the form can be refilled", () => {
    const r = parseWaitlist(form({ ...valid, portfolio_size: "12.5", note: "hello", wants_pilot: "on" }));
    expect(r).toEqual({
      kind: "invalid",
      error: "Enter a whole number.",
      values: { ...valid, portfolio_size: "12.5", note: "hello", wants_pilot: "on" },
    });
  });

  it.each([
    [{ ...valid, email: "not-an-email" }, "Enter a valid email address."],
    [{ ...valid, name: "   " }, "Enter your name."],
    [{ ...valid, role: "tenant" }, "Choose who you are."],
    [{ ...valid, portfolio_size: "-1" }, "Enter a whole number."],
    [{ ...valid, portfolio_size: "1e3" }, "Enter a whole number."],
    [{ ...valid, portfolio_size: "0x10" }, "Enter a whole number."],
    [{ ...valid, portfolio_size: "150000" }, "Enter a number up to 100,000."],
  ])("rejects %o", (fields, error) => {
    expect(parseWaitlist(form(fields))).toMatchObject({ kind: "invalid", error });
  });
});
