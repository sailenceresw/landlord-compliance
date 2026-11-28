import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  REGIONS,
  lookupPostcode,
  normalisePostcode,
  regionByName,
  registrationWindow,
} from "@/lib/domain/regions";

describe("regions", () => {
  it("matches the seeded migration exactly", () => {
    const sql = readFileSync("supabase/migrations/20261128000400_regions.sql", "utf8");
    const rows = [...sql.matchAll(/\('([a-z-]+)',\s*'([^']+)',\s*'(\d{4}-\d{2}-\d{2})',\s*'(\d{4}-\d{2}-\d{2})'\)/g)].map(
      ([, id, name, opensOn, deadline]) => ({ id, name, opensOn, deadline }),
    );
    expect(rows).toEqual(REGIONS);
  });

  it("normalises postcodes", () => {
    expect(normalisePostcode("b11aa")).toBe("B1 1AA");
    expect(normalisePostcode(" sw1a 2aa ")).toBe("SW1A 2AA");
    expect(normalisePostcode("not a postcode")).toBeNull();
  });

  it("maps postcodes.io region names", () => {
    expect(regionByName("Yorkshire and The Humber")?.id).toBe("yorkshire-and-humber");
    expect(regionByName("yorkshire and the humber")?.id).toBe("yorkshire-and-humber");
    expect(regionByName("London")?.id).toBe("london");
    expect(regionByName(null)).toBeNull();
  });

  it("works out the registration window", () => {
    const wm = REGIONS[0];
    expect(registrationWindow(wm, "2026-12-01")).toEqual({ phase: "not_open", daysUntilOpen: 14, daysUntilDeadline: 103 });
    expect(registrationWindow(wm, "2027-03-14")).toEqual({ phase: "open", daysUntilDeadline: 0 });
    expect(registrationWindow(wm, "2027-03-20")).toEqual({ phase: "overdue", daysOverdue: 6 });
  });

  it("looks up a postcode and ignores regions outside England", async () => {
    const reply = (body: unknown, status = 200) =>
      vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

    const england = await lookupPostcode(
      "b1 1aa",
      reply({ result: { postcode: "B1 1AA", country: "England", region: "West Midlands", admin_district: "Birmingham" } }),
    );
    expect(england).toMatchObject({ ok: true, region: { id: "west-midlands" }, adminDistrict: "Birmingham" });

    const wales = await lookupPostcode(
      "CF10 1AA",
      reply({ result: { postcode: "CF10 1AA", country: "Wales", region: null, admin_district: "Cardiff" } }),
    );
    expect(wales).toMatchObject({ ok: true, region: null });

    expect(await lookupPostcode("ZZ9 9ZZ", reply({ error: "not found" }, 404))).toEqual({ ok: false, reason: "not_found" });
    expect(await lookupPostcode("nope")).toEqual({ ok: false, reason: "invalid" });
    const failing = vi.fn().mockRejectedValue(new Error("down")) as unknown as typeof fetch;
    expect(await lookupPostcode("B1 1AA", failing)).toEqual({ ok: false, reason: "unavailable" });
  });
});
