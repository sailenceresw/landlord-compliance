import { daysBetween, type IsoDate } from "./dates";

/**
 * Regional rollout of the Register your rental property service.
 * Mirrors supabase/migrations/20261128000400_regions.sql; the database copy
 * is the source of truth at runtime, this copy powers the public postcode
 * checker and the tests. A unit test keeps the two in sync.
 */
export type Region = {
  id: string;
  name: string;
  opensOn: IsoDate;
  deadline: IsoDate;
};

export const REGIONS: readonly Region[] = [
  { id: "west-midlands", name: "West Midlands", opensOn: "2026-12-15", deadline: "2027-03-14" },
  { id: "east-of-england", name: "East of England", opensOn: "2027-01-15", deadline: "2027-04-14" },
  { id: "east-midlands", name: "East Midlands", opensOn: "2027-02-15", deadline: "2027-05-14" },
  { id: "south-east", name: "South East", opensOn: "2027-03-15", deadline: "2027-06-14" },
  { id: "yorkshire-and-humber", name: "Yorkshire and The Humber", opensOn: "2027-04-15", deadline: "2027-07-14" },
  { id: "north-west", name: "North West", opensOn: "2027-05-15", deadline: "2027-08-14" },
  { id: "north-east", name: "North East", opensOn: "2027-06-15", deadline: "2027-09-14" },
  { id: "london", name: "London", opensOn: "2027-07-15", deadline: "2027-10-14" },
  { id: "south-west", name: "South West", opensOn: "2027-08-15", deadline: "2027-11-14" },
];

/** UK postcode shape check; postcodes.io is the real validator. */
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i;

export function normalisePostcode(input: string): string | null {
  const compact = input.replace(/\s+/g, "").toUpperCase();
  if (!POSTCODE.test(compact)) return null;
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

/** Maps a postcodes.io region name to our region, tolerating small spelling differences. */
export function regionByName(name: string | null | undefined): Region | null {
  if (!name) return null;
  const key = name.toLowerCase().replace(/\bthe\b/g, "").replace(/[^a-z]/g, "");
  return REGIONS.find((r) => r.name.toLowerCase().replace(/\bthe\b/g, "").replace(/[^a-z]/g, "") === key) ?? null;
}

export type RegistrationWindow =
  | { phase: "not_open"; daysUntilOpen: number; daysUntilDeadline: number }
  | { phase: "open"; daysUntilDeadline: number }
  | { phase: "overdue"; daysOverdue: number };

export function registrationWindow(region: Pick<Region, "opensOn" | "deadline">, today: IsoDate): RegistrationWindow {
  const untilOpen = daysBetween(today, region.opensOn);
  const untilDeadline = daysBetween(today, region.deadline);
  if (untilDeadline < 0) return { phase: "overdue", daysOverdue: -untilDeadline };
  if (untilOpen > 0) return { phase: "not_open", daysUntilOpen: untilOpen, daysUntilDeadline: untilDeadline };
  return { phase: "open", daysUntilDeadline: untilDeadline };
}

export type PostcodeLookup =
  | { ok: true; postcode: string; country: string; region: Region | null; adminDistrict: string | null }
  | { ok: false; reason: "invalid" | "not_found" | "unavailable" };

/**
 * Looks a postcode up on postcodes.io (free, no key, ONS data).
 * Only England is covered by the register; Wales, Scotland and Northern
 * Ireland return region: null.
 */
export async function lookupPostcode(input: string, fetchImpl: typeof fetch = fetch): Promise<PostcodeLookup> {
  const postcode = normalisePostcode(input);
  if (!postcode) return { ok: false, reason: "invalid" };
  try {
    const res = await fetchImpl(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 404) return { ok: false, reason: "not_found" };
    if (!res.ok) return { ok: false, reason: "unavailable" };
    const body = (await res.json()) as {
      result?: { postcode: string; country: string; region: string | null; admin_district: string | null };
    };
    if (!body.result) return { ok: false, reason: "not_found" };
    const { result } = body;
    return {
      ok: true,
      postcode: result.postcode,
      country: result.country,
      region: result.country === "England" ? regionByName(result.region) : null,
      adminDistrict: result.admin_district,
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
