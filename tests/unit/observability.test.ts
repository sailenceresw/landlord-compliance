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

describe("scrubProperties", () => {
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
