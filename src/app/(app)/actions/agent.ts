"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/action-form";
import { getSession, listPropertySummaries, logEvent, type LandlordRow } from "@/lib/data";
import { todayInLondon } from "@/lib/domain/dates";
import { chaseEmail } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ChaseSchema = z.object({
  landlord_ids: z.array(z.uuid()).min(1, "Tick at least one landlord.").max(200),
  note: z.string().trim().max(500),
});

/**
 * Bulk chaser. Each selected landlord gets one email listing what is
 * outstanding across their properties. At most one chase per landlord per
 * day (enforced by the reminders unique key), and each send is audited.
 */
export async function chaseLandlords(_: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  if (!session.organisation) return { error: "Only agents and accountants can chase landlords." };
  const parsed = ChaseSchema.safeParse({
    landlord_ids: formData.getAll("landlord_ids"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createSupabaseServerClient();
  const [{ data: landlords }, summaries] = await Promise.all([
    supabase.from("landlords").select("*").in("id", parsed.data.landlord_ids),
    listPropertySummaries(),
  ]);

  const today = todayInLondon();
  let sent = 0;
  const skipped: string[] = [];

  for (const landlord of (landlords ?? []) as LandlordRow[]) {
    const items = summaries
      .filter((p) => p.landlord_id === landlord.id)
      .flatMap((p) => p.compliance.issues.map((i) => `${p.address_line1}: ${i.message}`));
    if (!landlord.email || items.length === 0) {
      skipped.push(`${landlord.full_name} (${landlord.email ? "nothing outstanding" : "no email"})`);
      continue;
    }

    // Claim today's chase slot first so a double click cannot send twice.
    const { data: claimed } = await supabase
      .from("reminders")
      .upsert(
        {
          organisation_id: session.organisation.id,
          target_type: "landlord",
          target_id: landlord.id,
          type: "chase",
          due_on: today,
          recipient: landlord.email,
        },
        { onConflict: "target_type,target_id,type,due_on", ignoreDuplicates: true },
      )
      .select("id");
    if (!claimed?.length) {
      skipped.push(`${landlord.full_name} (already chased today)`);
      continue;
    }

    const result = await sendEmail(
      chaseEmail({
        to: landlord.email,
        landlordName: landlord.full_name,
        agencyName: session.organisation.name,
        items,
        note: parsed.data.note || undefined,
        link: `${env.siteUrl()}/dashboard`,
      }),
    );
    await supabase
      .from("reminders")
      .update(result.ok ? { sent_at: new Date().toISOString() } : { error: result.error })
      .eq("id", claimed[0].id);
    if (result.ok) {
      sent++;
      await logEvent("email.chase", "landlords", landlord.id, { to: landlord.email, items: items.length });
    } else {
      skipped.push(`${landlord.full_name} (send failed)`);
    }
  }

  revalidatePath("/dashboard");
  const tail = skipped.length ? ` Skipped: ${skipped.join(", ")}.` : "";
  return { message: `Chased ${sent} landlord${sent === 1 ? "" : "s"}.${tail}` };
}
