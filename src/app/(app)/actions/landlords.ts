"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/action-form";
import { getSession, logEvent, type LandlordRow } from "@/lib/data";
import { inviteEmail } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const optional = z
  .string()
  .trim()
  .max(300)
  .transform((v) => (v === "" ? null : v));

const LandlordSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the landlord's full name").max(200),
  email: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.email("Enter a valid email").nullable()),
  phone: optional,
  correspondence_address: optional,
  is_company: z.boolean(),
  company_number: optional,
});

function parseLandlord(formData: FormData) {
  return LandlordSchema.safeParse({
    full_name: formData.get("full_name") ?? "",
    email: formData.get("email") ?? "",
    phone: formData.get("phone") ?? "",
    correspondence_address: formData.get("correspondence_address") ?? "",
    is_company: formData.get("is_company") === "on",
    company_number: formData.get("company_number") ?? "",
  });
}

export async function createLandlord(_: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  if (!session.organisation) return { error: "Set up your organisation first." };
  const parsed = parseLandlord(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("landlords")
    .insert({ ...parsed.data, organisation_id: session.organisation.id })
    .select("id")
    .single();
  if (error) return { error: "Could not save the landlord." };
  redirect(`/landlords/${data.id}`);
}

export async function updateLandlord(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("id"));
  const parsed = parseLandlord(formData);
  if (!id.success) return { error: "Unknown landlord." };
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("landlords").update(parsed.data).eq("id", id.data);
  if (error) return { error: "Could not save the changes." };
  revalidatePath(`/landlords/${id.data}`);
  revalidatePath("/properties", "layout");
  return { message: "Saved." };
}

export async function inviteLandlord(_: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success || !session.organisation) return { error: "Unknown landlord." };

  const supabase = await createSupabaseServerClient();
  const { data: landlord } = await supabase.from("landlords").select("*").eq("id", id.data).single<LandlordRow>();
  if (!landlord?.email) return { error: "Add the landlord's email address first." };
  if (landlord.user_id) return { error: "This landlord already has a login." };

  const { data: invite, error } = await supabase
    .from("landlord_invites")
    .insert({ landlord_id: landlord.id, email: landlord.email, created_by: session.userId })
    .select("token")
    .single();
  if (error) return { error: "Could not create the invite." };

  const sent = await sendEmail(
    inviteEmail({
      to: landlord.email,
      landlordName: landlord.full_name,
      agencyName: session.organisation.name,
      link: `${env.siteUrl()}/invite/${invite.token}`,
    }),
  );
  if (!sent.ok) return { error: `Invite created but the email failed: ${sent.error}` };
  await logEvent("email.invite", "landlords", landlord.id, { to: landlord.email });
  return { message: `Invite sent to ${landlord.email}.` };
}

export async function acceptInvite(formData: FormData) {
  const token = z.uuid().safeParse(formData.get("token"));
  if (!token.success) redirect("/dashboard");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("accept_invite", { p_token: token.data });
  if (error) redirect(`/invite/${token.data}?error=${encodeURIComponent(error.message)}`);
  redirect("/dashboard");
}
