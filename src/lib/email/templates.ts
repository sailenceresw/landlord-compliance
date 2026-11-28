import { CERTIFICATE_LABELS, type CertificateType } from "@/lib/domain/certificates";
import { formatUkDate } from "@/lib/domain/dates";
import type { Email } from "./send";

/** Email copy, kept short and plain so it reads well on a phone. */

export function certificateExpiryEmail(p: {
  to: string;
  landlordName: string;
  address: string;
  type: CertificateType;
  expiresOn: string;
  daysLeft: number;
  link: string;
}): Email {
  const label = CERTIFICATE_LABELS[p.type];
  return {
    to: p.to,
    subject: `${label} for ${p.address} expires in ${p.daysLeft} days`,
    text: `Hello ${p.landlordName},

The ${label.toLowerCase()} for ${p.address} expires on ${formatUkDate(p.expiresOn)}.

Book the renewal now and upload the new certificate here:
${p.link}

You are getting this because the property is on your compliance account.`,
  };
}

export function registrationDeadlineEmail(p: {
  to: string;
  landlordName: string;
  address: string;
  region: string;
  deadline: string;
  daysLeft: number;
  link: string;
}): Email {
  return {
    to: p.to,
    subject: `Register ${p.address} by ${formatUkDate(p.deadline)}`,
    text: `Hello ${p.landlordName},

Landlords in ${p.region} must register each rented property on the government's Register your rental property service by ${formatUkDate(p.deadline)}. That is ${p.daysLeft} days away.

Your checklist and data pack for ${p.address} are here:
${p.link}

Registration is done on GOV.UK by you, the landlord. We prepare everything you need to enter.`,
  };
}

export function chaseEmail(p: {
  to: string;
  landlordName: string;
  agencyName: string;
  items: string[];
  link: string;
  note?: string;
}): Email {
  return {
    to: p.to,
    subject: `${p.agencyName}: ${p.items.length} item${p.items.length === 1 ? "" : "s"} needed for your rental compliance`,
    text: `Hello ${p.landlordName},

${p.agencyName} needs the following to keep your properties compliant:

${p.items.map((i) => `- ${i}`).join("\n")}
${p.note ? `\n${p.note}\n` : ""}
You can upload documents and check your status here:
${p.link}`,
  };
}

export function inviteEmail(p: { to: string; landlordName: string; agencyName: string; link: string }): Email {
  return {
    to: p.to,
    subject: `${p.agencyName} invited you to track your rental compliance`,
    text: `Hello ${p.landlordName},

${p.agencyName} has set up your properties so you can see registration deadlines and certificate expiry dates in one place.

Accept the invite and sign in with this email address:
${p.link}

The link works for 14 days.`,
  };
}
