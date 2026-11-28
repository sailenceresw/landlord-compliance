import { describe, expect, it } from "vitest";
import { bucketFor, certificateBucket, deadlineBucket } from "@/lib/domain/reminders";

describe("reminder buckets", () => {
  it("picks the smallest offset covering the days left", () => {
    expect(bucketFor("2027-01-01", "2027-01-25", [60, 30, 7])).toBe(30);
    expect(bucketFor("2027-01-01", "2027-01-08", [60, 30, 7])).toBe(7);
    expect(bucketFor("2027-01-01", "2027-01-01", [60, 30, 7])).toBe(7);
  });

  it("returns null when nothing is due yet or the date has passed", () => {
    expect(certificateBucket("2027-01-01", "2027-06-01")).toBeNull();
    expect(certificateBucket("2027-01-02", "2027-01-01")).toBeNull();
  });

  it("uses deadline offsets for registration", () => {
    expect(deadlineBucket("2027-03-01", "2027-03-14")).toBe(14);
    expect(deadlineBucket("2027-02-01", "2027-03-14")).toBeNull();
  });
});
