import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { CertificateType } from "@/lib/domain/certificates";
import { REMINDER_OFFSETS_DAYS } from "@/lib/domain/certificates";
import { addDays, daysBetween, todayInLondon } from "@/lib/domain/dates";
import { DEADLINE_OFFSETS_DAYS, certificateBucket, deadlineBucket } from "@/lib/domain/reminders";
import { certificateExpiryEmail, registrationDeadlineEmail } from "@/lib/email/templates";
import { sendEmail, type Email } from "@/lib/email/send";
import { env } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Daily job (Vercel Cron, see vercel.json). Finds certificates about to
 * expire and unregistered properties near their regional deadline, records
 * one reminder per bucket, and emails the landlord. Safe to run more than
 * once a day: the reminders unique key stops duplicates.
 */

type Landlord = { id: string; full_name: string; email: string | null; organisation_id: string };
type Planned = {
  organisation_id: string;
  target_type: "certificate" | "property";
  target_id: string;
  type: string;
  due_on: string;
  recipient: string | null;
  email: Email | null;
};

function authorised(request: NextRequest): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${env.cronSecret()}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const today = todayInLondon();
  const site = env.siteUrl();
  const planned: Planned[] = [];

  // 1. Certificates: only the newest confirmed certificate of each type per property counts.
  const horizon = addDays(today, Math.max(...REMINDER_OFFSETS_DAYS));
  const { data: soon, error: certError } = await admin
    .from("certificates")
    .select("id, property_id, type, expires_on, property:properties(address_line1, landlord:landlords(id, full_name, email, organisation_id))")
    .eq("status", "confirmed")
    .gte("expires_on", today)
    .lte("expires_on", horizon)
    .limit(2000);
  if (certError) return NextResponse.json({ error: certError.message }, { status: 500 });

  type SoonRow = {
    id: string;
    property_id: string;
    type: CertificateType;
    expires_on: string;
    property: { address_line1: string; landlord: Landlord };
  };
  const soonRows = (soon ?? []) as unknown as SoonRow[];

  const propertyIds = [...new Set(soonRows.map((c) => c.property_id))];
  const { data: newer } = propertyIds.length
    ? await admin
        .from("certificates")
        .select("property_id, type, expires_on")
        .eq("status", "confirmed")
        .in("property_id", propertyIds)
        .gt("expires_on", horizon)
    : { data: [] };
  const renewed = new Set((newer ?? []).map((c) => `${c.property_id}:${c.type}`));

  for (const c of soonRows) {
    if (renewed.has(`${c.property_id}:${c.type}`)) continue;
    const bucket = certificateBucket(today, c.expires_on);
    if (bucket === null) continue;
    const landlord = c.property.landlord;
    planned.push({
      organisation_id: landlord.organisation_id,
      target_type: "certificate",
      target_id: c.id,
      type: `certificate_expiry_${bucket}`,
      due_on: c.expires_on,
      recipient: landlord.email,
      email: landlord.email
        ? certificateExpiryEmail({
            to: landlord.email,
            landlordName: landlord.full_name,
            address: c.property.address_line1,
            type: c.type,
            expiresOn: c.expires_on,
            daysLeft: daysBetween(today, c.expires_on),
            link: `${site}/properties/${c.property_id}#certificates`,
          })
        : null,
    });
  }

  // 2. Registration deadlines, for regions that are open now.
  const { data: regions } = await admin
    .from("regions")
    .select("id, name, deadline")
    .lte("opens_on", today)
    .gte("deadline", today)
    .lte("deadline", addDays(today, Math.max(...DEADLINE_OFFSETS_DAYS)));

  for (const region of regions ?? []) {
    const bucket = deadlineBucket(today, region.deadline);
    if (bucket === null) continue;
    const { data: props } = await admin
      .from("properties")
      .select("id, address_line1, landlord:landlords(id, full_name, email, organisation_id)")
      .eq("region_id", region.id)
      .neq("registration_status", "registered")
      .limit(2000);
    for (const p of (props ?? []) as unknown as { id: string; address_line1: string; landlord: Landlord }[]) {
      planned.push({
        organisation_id: p.landlord.organisation_id,
        target_type: "property",
        target_id: p.id,
        type: `registration_deadline_${bucket}`,
        due_on: region.deadline,
        recipient: p.landlord.email,
        email: p.landlord.email
          ? registrationDeadlineEmail({
              to: p.landlord.email,
              landlordName: p.landlord.full_name,
              address: p.address_line1,
              region: region.name,
              deadline: region.deadline,
              daysLeft: daysBetween(today, region.deadline),
              link: `${site}/properties/${p.id}/pack`,
            })
          : null,
      });
    }
  }

  // 3. Claim each reminder, then send only the ones this run inserted.
  let sent = 0;
  let failed = 0;
  for (const item of planned) {
    const { email, ...row } = item;
    const { data: claimed } = await admin
      .from("reminders")
      .upsert(row, { onConflict: "target_type,target_id,type,due_on", ignoreDuplicates: true })
      .select("id");
    if (!claimed?.length) continue;

    const result = email ? await sendEmail(email) : ({ ok: false, error: "no email on file" } as const);
    await admin
      .from("reminders")
      .update(result.ok ? { sent_at: new Date().toISOString() } : { error: result.error })
      .eq("id", claimed[0].id);
    if (result.ok) {
      sent++;
      await admin.from("audit_log").insert({
        organisation_id: item.organisation_id,
        action: "email.reminder",
        record_table: item.target_type === "certificate" ? "certificates" : "properties",
        record_id: item.target_id,
        detail: { type: item.type, to: item.recipient },
      });
    } else {
      failed++;
    }
  }

  return NextResponse.json({ today, considered: planned.length, sent, failed });
}
