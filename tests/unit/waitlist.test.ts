import { describe, expect, it } from "vitest";
import { parseWaitlist } from "@/lib/domain/waitlist";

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
    expect(parseWaitlist(form({ ...valid, website: "http://spam.example" }))).toEqual({ kind: "bot" });
  });

  it.each([
    [{ ...valid, email: "not-an-email" }, "Enter a valid email address."],
    [{ ...valid, name: "   " }, "Enter your name."],
    [{ ...valid, role: "tenant" }, "Choose who you are."],
    [{ ...valid, portfolio_size: "12.5" }, "Enter a whole number."],
    [{ ...valid, portfolio_size: "-1" }, "Enter a whole number."],
  ])("rejects %o", (fields, error) => {
    expect(parseWaitlist(form(fields))).toEqual({ kind: "invalid", error });
  });
});
