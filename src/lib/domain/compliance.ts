import {
  CERTIFICATE_LABELS,
  certificateState,
  epcMeetsMinimum,
  requiredCertificates,
  type CertificateState,
  type CertificateType,
} from "./certificates";
import type { IsoDate } from "./dates";
import { registrationWindow, type Region } from "./regions";
import { isReadyToRegister, type FieldContext } from "./registration";

export type ComplianceCertificate = {
  type: CertificateType;
  /** Only "confirmed" counts. AI suggestions awaiting review never do. */
  status: "pending_review" | "confirmed" | "rejected";
  expires_on: IsoDate | null;
  epc_rating?: string | null;
};

export type ComplianceInput = FieldContext & {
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

  const required = requiredCertificates(input.property);
  const perCert = 60 / required.length;
  const states: ComplianceResult["certificates"] = {};
  // A person must confirm a certificate before it counts. Filtering here, not
  // in callers, means no caller can score a property on an AI guess.
  const confirmed = input.certificates.filter((c) => c.status === "confirmed");

  for (const type of required) {
    // Use the latest-expiring confirmed certificate of each type.
    const best = confirmed
      .filter((c) => c.type === type)
      .sort((a, b) => (b.expires_on ?? "").localeCompare(a.expires_on ?? ""))[0];
    const state = certificateState(best?.expires_on, input.today);
    states[type] = state;

    if (state === "valid") score += perCert;
    else if (state === "expiring") {
      score += perCert / 2;
      issues.push({ severity: "medium", message: `${CERTIFICATE_LABELS[type]} expires soon` });
    } else {
      issues.push({
        severity: "high",
        message: `${CERTIFICATE_LABELS[type]} ${state === "expired" ? "has expired" : "is missing"}`,
      });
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
