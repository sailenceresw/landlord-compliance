import { describe, expect, it } from "vitest";
import { sanitizeUrl, scrubProperties } from "@/lib/observability";

const ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

describe("sanitizeUrl", () => {
  it("drops query strings, which can carry receipt paths and AI-read amounts", () => {
    expect(
      sanitizeUrl(`https://app.example/properties/${ID}/transactions/new?receipt=${ID}/r.pdf&suggestion={"amount":"120"}`),
    ).toBe("https://app.example/properties/:id/transactions/new");
  });

  it("replaces invite tokens", () => {
    expect(sanitizeUrl(`https://app.example/invite/${ID}`)).toBe("https://app.example/invite/:token");
    expect(sanitizeUrl("/invite/not-a-uuid-token")).toBe("/invite/:token");
  });

  it("replaces every id in a path and keeps relative paths relative", () => {
    expect(sanitizeUrl(`/properties/${ID}/certificates/${ID.toUpperCase()}`)).toBe("/properties/:id/certificates/:id");
  });

  it("drops where a signed-out visitor was going", () => {
    expect(sanitizeUrl("https://app.example/login?next=%2Flandlords%2F" + ID)).toBe("https://app.example/login");
  });

  it("drops fragments and leaves empty values alone", () => {
    expect(sanitizeUrl("https://app.example/#pilot")).toBe("https://app.example/");
    expect(sanitizeUrl("")).toBe("");
  });

  it("leaves values that are not URLs or paths unchanged", () => {
    // PostHog's placeholder for a visit with no referrer.
    expect(sanitizeUrl("$direct")).toBe("$direct");
  });
});

describe("storage object paths", () => {
  it("hides uploaded file names, which can contain an address", () => {
    expect(
      sanitizeUrl(`https://x.supabase.co/storage/v1/object/sign/documents/${ID}/${ID}-Gas_cert_12_Acacia_Ave.pdf?token=t`),
    ).toBe("https://x.supabase.co/storage/v1/object/sign/documents/:path");
    expect(sanitizeUrl(`/storage/v1/object/documents/${ID}/r-receipt.jpg`)).toBe("/storage/v1/object/documents/:path");
  });
});

describe("scrubProperties", () => {
  it("cleans URLs under any key and at any depth", () => {
    expect(
      scrubProperties({
        $session_entry_pathname: `/invite/${ID}`,
        $session_entry_referrer: "https://search.example/?q=carol",
        $initial_person_info: { r: "https://search.example/?q=carol", u: `https://app.example/invite/${ID}` },
        $set_once: { $initial_pathname: `/properties/${ID}` },
        list: [`/landlords/${ID}`],
      }),
    ).toEqual({
      $session_entry_pathname: "/invite/:token",
      $session_entry_referrer: "https://search.example/",
      $initial_person_info: { r: "https://search.example/", u: "https://app.example/invite/:token" },
      $set_once: { $initial_pathname: "/properties/:id" },
      list: ["/landlords/:id"],
    });
  });

  it("leaves dates and other non-plain objects intact", () => {
    const when = new Date("2026-11-28T10:00:00Z");
    const out = scrubProperties({ timestamp: when });
    expect(out.timestamp).toBe(when);
  });

  it("cleans URL-like analytics properties and leaves the rest", () => {
    expect(
      scrubProperties({
        $current_url: `https://app.example/invite/${ID}?x=1`,
        $pathname: `/properties/${ID}`,
        $referrer: "https://search.example/?q=landlord+carol",
        $browser: "Chrome",
        count: 3,
      }),
    ).toEqual({
      $current_url: "https://app.example/invite/:token",
      $pathname: "/properties/:id",
      $referrer: "https://search.example/",
      $browser: "Chrome",
      count: 3,
    });
  });
});
