import { addMonths, daysBetween, type IsoDate } from "./dates";

export type CertificateType = "gas_safety" | "eicr" | "epc" | "other";

/** Mirrors the certificate_status enum in the database. */
export type CertificateStatus = "pending_review" | "confirmed" | "rejected";

export const CERTIFICATE_LABELS: Record<CertificateType, string> = {
  gas_safety: "Gas safety certificate",
  eicr: "Electrical safety report (EICR)",
  epc: "Energy Performance Certificate (EPC)",
  other: "Other document",
};

/**
 * How long each certificate lasts in England when the document itself does
 * not print an expiry date.
 * - Gas safety: checked every 12 months (Gas Safety (Installation and Use) Regs 1998).
 * - EICR: at least every 5 years (Electrical Safety Standards Regs 2020).
 * - EPC: valid for 10 years.
 */
export const VALIDITY_MONTHS: Record<Exclude<CertificateType, "other">, number> = {
  gas_safety: 12,
  eicr: 60,
  epc: 120,
};

/** Days before expiry at which we start warning. */
export const EXPIRING_SOON_DAYS = 30;

/** Reminder emails go out at these points before expiry. */
export const REMINDER_OFFSETS_DAYS = [60, 30, 7] as const;

export function defaultExpiry(type: CertificateType, issuedOn: IsoDate | null): IsoDate | null {
  if (!issuedOn || type === "other") return null;
  return addMonths(issuedOn, VALIDITY_MONTHS[type]);
}

export type CertificateState = "valid" | "expiring" | "expired" | "missing";

export function certificateState(expiresOn: IsoDate | null | undefined, today: IsoDate): CertificateState {
  if (!expiresOn) return "missing";
  const days = daysBetween(today, expiresOn);
  if (days < 0) return "expired";
  if (days <= EXPIRING_SOON_DAYS) return "expiring";
  return "valid";
}

/** Certificates a let property needs. Gas safety only applies with a gas supply. */
export function requiredCertificates(property: { has_gas: boolean }): Exclude<CertificateType, "other">[] {
  return property.has_gas ? ["gas_safety", "eicr", "epc"] : ["eicr", "epc"];
}

/** A rented home in England needs EPC band E or better (MEES regulations). */
export function epcMeetsMinimum(rating: string | null | undefined): boolean | null {
  if (!rating) return null;
  return "ABCDE".includes(rating.toUpperCase());
}
