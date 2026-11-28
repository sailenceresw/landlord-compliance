import type { CertificateState } from "@/lib/domain/certificates";
import type { ComplianceResult } from "@/lib/domain/compliance";
import { Badge } from "./ui";

export function LevelBadge({ result }: { result: ComplianceResult }) {
  const map = {
    compliant: { tone: "green", text: "Compliant" },
    action_needed: { tone: "amber", text: "Action needed" },
    at_risk: { tone: "red", text: "At risk" },
  } as const;
  const { tone, text } = map[result.level];
  return (
    <Badge tone={tone}>
      {text} · {result.score}
    </Badge>
  );
}

export function CertBadge({ state }: { state: CertificateState | undefined }) {
  if (!state) return <Badge>Not needed</Badge>;
  const map = {
    valid: ["green", "In date"],
    expiring: ["amber", "Expiring"],
    expired: ["red", "Expired"],
    missing: ["red", "Missing"],
  } as const;
  const [tone, text] = map[state];
  return <Badge tone={tone}>{text}</Badge>;
}

export function RegistrationBadge({ status }: { status: ComplianceResult["registration"] }) {
  if (status === "registered") return <Badge tone="green">Registered</Badge>;
  if (status === "ready") return <Badge tone="amber">Ready to submit</Badge>;
  return <Badge tone="grey">Details missing</Badge>;
}
