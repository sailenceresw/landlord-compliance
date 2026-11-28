import { addDays, addMonths, daysBetween, type IsoDate } from "./dates";

/** Mirrors the certificate_type enum in the database. */
export type CertificateType =
  | "gas_safety"
  | "eicr"
  | "epc"
  | "hmo_licence"
  | "fire_risk_assessment"
  | "legionella_risk_assessment"
  | "deposit_protection"
  | "smoke_co_alarms"
  | "right_to_rent"
  | "tenant_information"
  | "other";

/** Everything a let property can be required to have; "other" never counts. */
export type ComplianceItem = Exclude<CertificateType, "other">;

/** Mirrors the certificate_status enum in the database. */
export type CertificateStatus = "pending_review" | "confirmed" | "rejected";

/** What the property needs to know to decide which items apply. */
export type ItemContext = { has_gas: boolean; is_hmo: boolean; has_deposit: boolean };

type ItemRule = {
  label: string;
  /** "document": an uploaded file. "check": a dated record with no file. */
  kind: "document" | "check";
  /** Months a document lasts, or "tenancy": it must be done for the current tenancy. */
  renewal: number | "tenancy";
  appliesTo: (p: ItemContext) => boolean;
  help: string;
};

const always = () => true;

/**
 * Letting compliance items for England, as understood in November 2026.
 * Periods are the legal maximum where one exists and common practice where
 * the law only requires an assessment to be kept current. Check GOV.UK.
 */
export const COMPLIANCE_ITEMS: Record<ComplianceItem, ItemRule> = {
  gas_safety: {
    label: "Gas safety certificate",
    kind: "document",
    renewal: 12, // Gas Safety (Installation and Use) Regulations 1998
    appliesTo: (p) => p.has_gas,
    help: "Annual check by a Gas Safe engineer.",
  },
  eicr: {
    label: "Electrical safety report (EICR)",
    kind: "document",
    renewal: 60, // Electrical Safety Standards Regulations 2020
    appliesTo: always,
    help: "At least every 5 years.",
  },
  epc: {
    label: "Energy Performance Certificate (EPC)",
    kind: "document",
    renewal: 120,
    appliesTo: always,
    help: "Valid for 10 years; band E or better to let.",
  },
  hmo_licence: {
    label: "HMO licence",
    kind: "document",
    renewal: 60, // usually issued for up to 5 years; the licence's own date wins
    appliesTo: (p) => p.is_hmo,
    help: "From the local council, for licensable HMOs.",
  },
  fire_risk_assessment: {
    label: "Fire risk assessment",
    kind: "document",
    renewal: 12, // reviewed at least yearly in practice
    appliesTo: (p) => p.is_hmo,
    help: "For HMOs and shared parts of a building.",
  },
  legionella_risk_assessment: {
    label: "Legionella risk assessment",
    kind: "document",
    renewal: 24, // the law requires a current assessment; 2-yearly review is common practice
    appliesTo: always,
    help: "Assess the water system's risk and keep it under review.",
  },
  deposit_protection: {
    label: "Deposit protection certificate",
    kind: "document",
    renewal: "tenancy",
    appliesTo: (p) => p.has_deposit,
    help: "Protect the deposit within 30 days and give the tenant the details.",
  },
  smoke_co_alarms: {
    label: "Smoke and carbon monoxide alarms checked",
    kind: "check",
    renewal: "tenancy",
    appliesTo: always,
    help: "Alarms must be working on the first day of each tenancy.",
  },
  right_to_rent: {
    label: "Right to rent check",
    kind: "check",
    renewal: "tenancy",
    appliesTo: always,
    help: "Record the date only. Do not upload the tenant's ID documents here.",
  },
  tenant_information: {
    label: "Renters' Rights Act information given",
    kind: "check",
    renewal: "tenancy",
    appliesTo: always,
    help: "The government information sheet or written statement given to the tenant.",
  },
};

export const CERTIFICATE_LABELS: Record<CertificateType, string> = {
  ...(Object.fromEntries(Object.entries(COMPLIANCE_ITEMS).map(([k, v]) => [k, v.label])) as Record<
    ComplianceItem,
    string
  >),
  other: "Other document",
};

/** Item types recorded with an uploaded file (plus "other"). */
export const DOCUMENT_TYPES = [
  ...(Object.keys(COMPLIANCE_ITEMS) as ComplianceItem[]).filter((t) => COMPLIANCE_ITEMS[t].kind === "document"),
  "other",
] as CertificateType[];

/**
 * Item types recorded as a dated check with no file. The same list is in the
 * certificates_file_matches_kind constraint (migration 20261128000800); change
 * both together.
 */
export const CHECK_TYPES = (Object.keys(COMPLIANCE_ITEMS) as ComplianceItem[]).filter(
  (t) => COMPLIANCE_ITEMS[t].kind === "check",
);

export function isCheckType(type: CertificateType): boolean {
  return type !== "other" && COMPLIANCE_ITEMS[type].kind === "check";
}

/** Days before expiry at which we start warning. */
export const EXPIRING_SOON_DAYS = 30;

/** Reminder emails go out at these points before expiry. */
export const REMINDER_OFFSETS_DAYS = [60, 30, 7] as const;

/** A deposit must be protected within this many days of being received. */
export const DEPOSIT_PROTECTION_DAYS = 30;

/**
 * A per-tenancy record counts if made no more than this many days before the
 * tenancy starts. Right to rent checks are made before a tenancy begins (up to
 * 28 days ahead), and deposits and information are often handled before
 * move-in, so "on or after the start date" would wrongly mark them outdated.
 */
export const TENANCY_LEAD_DAYS = 28;

/** Expiry from the issue date, for items that renew on a fixed cycle. */
export function defaultExpiry(type: CertificateType, issuedOn: IsoDate | null): IsoDate | null {
  if (!issuedOn || type === "other") return null;
  const renewal = COMPLIANCE_ITEMS[type].renewal;
  return renewal === "tenancy" ? null : addMonths(issuedOn, renewal);
}

export type CertificateState = "valid" | "expiring" | "expired" | "missing";

export function certificateState(expiresOn: IsoDate | null | undefined, today: IsoDate): CertificateState {
  if (!expiresOn) return "missing";
  const days = daysBetween(today, expiresOn);
  if (days < 0) return "expired";
  if (days <= EXPIRING_SOON_DAYS) return "expiring";
  return "valid";
}

/** Items a let property needs, given its gas supply, HMO status and deposit. */
export function requiredCertificates(property: ItemContext): ComplianceItem[] {
  return (Object.keys(COMPLIANCE_ITEMS) as ComplianceItem[]).filter((t) => COMPLIANCE_ITEMS[t].appliesTo(property));
}

export type ItemRecord = { expires_on: IsoDate | null; issued_on?: IsoDate | null; epc_rating?: string | null };

export type ItemAssessment = {
  state: CertificateState;
  /** The record that decided the state, if any. */
  best: ItemRecord | null;
  /** Set when a per-tenancy record exists but predates the current tenancy. */
  outdated?: boolean;
  /** Set when a deposit was protected after the legal deadline. */
  late?: boolean;
};

/**
 * The state of one item from the confirmed records of that type.
 * Fixed-cycle items use the latest expiry. Per-tenancy items count when done
 * for the current tenancy: no more than TENANCY_LEAD_DAYS before it started
 * (any record counts when the start date is unknown).
 */
export function assessItem(
  type: ComplianceItem,
  records: ItemRecord[],
  tenancyStart: IsoDate | null,
  today: IsoDate,
): ItemAssessment {
  if (COMPLIANCE_ITEMS[type].renewal !== "tenancy") {
    const best = [...records].sort((a, b) => (b.expires_on ?? "").localeCompare(a.expires_on ?? ""))[0] ?? null;
    return { state: certificateState(best?.expires_on, today), best };
  }

  const dated = records.filter((r) => r.issued_on);
  const best = [...dated].sort((a, b) => (b.issued_on ?? "").localeCompare(a.issued_on ?? ""))[0] ?? null;
  if (!best?.issued_on) return { state: "missing", best: null };
  if (!isForCurrentTenancy(best.issued_on, tenancyStart)) return { state: "missing", best, outdated: true };

  // Lateness is judged on the first protection for this tenancy: a deposit
  // protected on time and later moved to another scheme was not late.
  let late = false;
  if (type === "deposit_protection" && tenancyStart) {
    const first = dated
      .map((r) => r.issued_on as IsoDate)
      .filter((d) => isForCurrentTenancy(d, tenancyStart))
      .sort()[0];
    late = first > addDays(tenancyStart, DEPOSIT_PROTECTION_DAYS);
  }
  return { state: "valid", best, late };
}

/** Whether a per-tenancy record was made for the current tenancy. */
export function isForCurrentTenancy(doneOn: IsoDate | null, tenancyStart: IsoDate | null): boolean {
  if (!doneOn) return false;
  return !tenancyStart || doneOn >= addDays(tenancyStart, -TENANCY_LEAD_DAYS);
}

export function isPerTenancy(type: CertificateType): boolean {
  return type !== "other" && COMPLIANCE_ITEMS[type].renewal === "tenancy";
}

/** A rented home in England needs EPC band E or better (MEES regulations). */
export function epcMeetsMinimum(rating: string | null | undefined): boolean | null {
  if (!rating) return null;
  return "ABCDE".includes(rating.toUpperCase());
}
