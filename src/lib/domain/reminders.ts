import { REMINDER_OFFSETS_DAYS } from "./certificates";
import { daysBetween, type IsoDate } from "./dates";

/** Reminder points before a registration deadline. */
export const DEADLINE_OFFSETS_DAYS = [30, 14, 7] as const;

/**
 * Which reminder bucket a date falls in, or null if none is due yet.
 * The bucket is the smallest offset that still covers the days left, so a
 * job that missed a day still sends the right reminder, and each bucket
 * fires at most once per target (the reminders table enforces that).
 *
 *   bucketFor("2027-01-01", "2027-01-25", [60, 30, 7]) -> 30  (24 days left)
 */
export function bucketFor(today: IsoDate, due: IsoDate, offsets: readonly number[]): number | null {
  const daysLeft = daysBetween(today, due);
  if (daysLeft < 0) return null;
  const sorted = [...offsets].sort((a, b) => a - b);
  return sorted.find((o) => daysLeft <= o) ?? null;
}

export function certificateBucket(today: IsoDate, expiresOn: IsoDate) {
  return bucketFor(today, expiresOn, REMINDER_OFFSETS_DAYS);
}

export function deadlineBucket(today: IsoDate, deadline: IsoDate) {
  return bucketFor(today, deadline, DEADLINE_OFFSETS_DAYS);
}
