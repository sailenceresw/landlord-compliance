import {
  assessItem,
  CERTIFICATE_LABELS,
  COMPLIANCE_ITEMS,
  epcMeetsMinimum,
  requiredCertificates,
  type CertificateState,
  type CertificateStatus,
  type CertificateType,
} from "./certificates";
import type { IsoDate } from "./dates";
import { registrationWindow, type Region } from "./regions";
import { isReadyToRegister, type FieldContext } from "./registration";

export type ComplianceCertificate = {
  type: CertificateType;
  /** Only "confirmed" counts. AI suggestions awaiting review never do. */
  status: CertificateStatus;
  issued_on?: IsoDate | null;
  expires_on: IsoDate | null;
  epc_rating?: string | null;
};

export type ComplianceInput = Omit<FieldContext, "property"> & {
  /** has_deposit is optional for callers that predate it; it defaults to true. */
  property: FieldContext["property"] & { has_deposit?: boolean };
  registrationStatus: "not_started" | "in_progress" | "ready" | "registered";
  region: Pick<Region, "opensOn" | "deadline"> | null;
  /** Every certificate on the property; unconfirmed ones are ignored here. */
  certificates: ComplianceCertificate[];
  today: IsoDate;
};

export type ComplianceLevel = "compliant" | "action_needed" | "at_risk";

export type ComplianceIssue = {
  severity: "high" | "medium";
  message: string;
};

export type ComplianceResult = {
  score: number; // 0–100
  level: ComplianceLevel;
  registration: "registered" | "ready" | "incomplete";
  certificates: Partial<Record<CertificateType, CertificateState>>;
  issues: ComplianceIssue[];
};

/**
 * One status per property. Registration counts for 40 points, the required
 * certificates share the other 60. Anything legally overdue (deadline passed
 * unregistered, or a certificate expired or missing) makes the property
 * "at risk" whatever the score.
 */
export function assessCompliance(input: ComplianceInput): ComplianceResult {
  const issues: ComplianceIssue[] = [];
  let score = 0;

  const ready = isReadyToRegister(input);
  const registration =
    input.registrationStatus === "registered" ? "registered" : ready ? "ready" : "incomplete";

  if (registration === "registered") {
    score += 40;
  } else {
    if (registration === "ready") score += 20;
    const window = input.region ? registrationWindow(input.region, input.today) : null;
    if (window?.phase === "overdue") {
      issues.push({ severity: "high", message: `Registration deadline passed ${window.daysOverdue} days ago` });
    } else if (window?.phase === "open") {
      issues.push({
        severity: window.daysUntilDeadline <= 30 ? "high" : "medium",
        message: `Register within ${window.daysUntilDeadline} days`,
      });
    }
    if (registration === "incomplete") {
      issues.push({ severity: "medium", message: "Registration details incomplete" });
    }
  }

  const required = requiredCertificates({
    has_gas: input.property.has_gas,
    is_hmo: input.property.is_hmo,
    has_deposit: input.property.has_deposit ?? true,
  });
  const perItem = 60 / required.length;
  const states: ComplianceResult["certificates"] = {};
  // A person must confirm a certificate before it counts. Filtering here, not
  // in callers, means no caller can score a property on an AI guess.
  const confirmed = input.certificates.filter((c) => c.status === "confirmed");

  for (const type of required) {
    const label = CERTIFICATE_LABELS[type];
    const { state, best, outdated, late } = assessItem(
      type,
      confirmed.filter((c) => c.type === type),
      input.property.tenancy_start,
      input.today,
    );
    states[type] = state;

    if (state === "valid") score += perItem;
    else if (state === "expiring") {
      score += perItem / 2;
      issues.push({ severity: "medium", message: `${label} expires soon` });
    } else if (outdated) {
      issues.push({ severity: "high", message: `${label}: not recorded for the current tenancy` });
    } else {
      const done = COMPLIANCE_ITEMS[type].kind === "check" ? "not recorded" : "is missing";
      issues.push({ severity: "high", message: `${label} ${state === "expired" ? "has expired" : done}` });
    }

    if (late) {
      issues.push({ severity: "high", message: "Deposit was protected more than 30 days after the tenancy started" });
    }
    if (type === "epc" && best && epcMeetsMinimum(best.epc_rating) === false) {
      issues.push({ severity: "high", message: `EPC band ${best.epc_rating} is below the legal minimum of E` });
    }
  }

  const rounded = Math.round(score);
  const hasHigh = issues.some((i) => i.severity === "high");
  const level: ComplianceLevel = hasHigh ? "at_risk" : rounded === 100 ? "compliant" : "action_needed";

  return { score: rounded, level, registration, certificates: states, issues };
}
