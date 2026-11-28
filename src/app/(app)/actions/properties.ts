"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/action-form";
import { isIsoDate, todayInLondon } from "@/lib/domain/dates";
import { lookupPostcode } from "@/lib/domain/regions";
import { isReadyToRegister } from "@/lib/domain/registration";
import type { LandlordRow, PropertyRow } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const text = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

const isoDateOrNull = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || isIsoDate(v), "Enter a valid date");

const PropertySchema = z.object({
  address_line1: z.string().trim().min(3, "Enter the first line of the address").max(200),
  address_line2: text(),
  town: text(100),
  property_type: text(60),
  bedrooms: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 50), "Bedrooms must be 0 to 50"),
  has_gas: z.boolean(),
  is_hmo: z.boolean(),
  has_deposit: z.boolean(),
  tenancy_type: text(80),
  tenancy_start: isoDateOrNull,
});

function parseProperty(formData: FormData) {
  return PropertySchema.safeParse({
    address_line1: formData.get("address_line1") ?? "",
    address_line2: formData.get("address_line2") ?? "",
    town: formData.get("town") ?? "",
    property_type: formData.get("property_type") ?? "",
    bedrooms: formData.get("bedrooms") ?? "",
    has_gas: formData.get("has_gas") === "on",
    is_hmo: formData.get("is_hmo") === "on",
    has_deposit: formData.get("has_deposit") === "on",
    tenancy_type: formData.get("tenancy_type") ?? "",
    tenancy_start: formData.get("tenancy_start") ?? "",
  });
}

export async function createProperty(_: ActionState, formData: FormData): Promise<ActionState> {
  const landlordId = z.uuid().safeParse(formData.get("landlord_id"));
  if (!landlordId.success) return { error: "Choose a landlord." };
  const parsed = parseProperty(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const lookup = await lookupPostcode(String(formData.get("postcode") ?? ""));
  if (!lookup.ok && lookup.reason !== "unavailable") {
    return { error: lookup.reason === "invalid" ? "Enter a valid UK postcode." : "We could not find that postcode." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("properties")
    .insert({
      ...parsed.data,
      landlord_id: landlordId.data,
      postcode: lookup.ok ? lookup.postcode : String(formData.get("postcode")).toUpperCase().trim(),
      town: parsed.data.town ?? (lookup.ok ? lookup.adminDistrict : null),
      region_id: lookup.ok ? (lookup.region?.id ?? null) : null,
      registration_status: "in_progress",
    })
    .select("id")
    .single();
  if (error) return { error: "Could not save the property." };
  redirect(`/properties/${data.id}`);
}

export async function updateProperty(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Unknown property." };
  const parsed = parseProperty(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createSupabaseServerClient();
  const { data: current } = await supabase
    .from("properties")
    .select("*, landlord:landlords(*)")
    .eq("id", id.data)
    .single<PropertyRow & { landlord: LandlordRow }>();
  if (!current) return { error: "Unknown property." };

  const update: Partial<PropertyRow> = { ...parsed.data };

  // Re-resolve the region only when the postcode actually changed.
  const postcodeInput = String(formData.get("postcode") ?? "").trim();
  if (postcodeInput && postcodeInput.replace(/\s/g, "").toUpperCase() !== current.postcode.replace(/\s/g, "")) {
    const lookup = await lookupPostcode(postcodeInput);
    if (!lookup.ok) return { error: "We could not check that postcode." };
    update.postcode = lookup.postcode;
    update.region_id = lookup.region?.id ?? null;
  }

  // Keep the stored status in step with the checklist, unless already registered.
  if (current.registration_status !== "registered") {
    const next = { ...current, ...update };
    update.registration_status = isReadyToRegister({ landlord: current.landlord, property: next }) ? "ready" : "in_progress";
  }

  const { error } = await supabase.from("properties").update(update).eq("id", id.data);
  if (error) return { error: "Could not save the changes." };
  revalidatePath(`/properties/${id.data}`);
  return { message: "Saved." };
}

const RegisteredSchema = z.object({
  id: z.uuid(),
  registration_number: z.string().trim().min(3, "Enter the registration number from GOV.UK").max(60),
  registered_on: z.string().refine(isIsoDate, "Enter the date you registered"),
});

export async function markRegistered(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = RegisteredSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (parsed.data.registered_on > todayInLondon()) return { error: "The registration date cannot be in the future." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("properties")
    .update({
      registration_status: "registered",
      registration_number: parsed.data.registration_number,
      registered_on: parsed.data.registered_on,
    })
    .eq("id", parsed.data.id);
  if (error) return { error: "Could not save." };
  revalidatePath(`/properties/${parsed.data.id}`);
  return { message: "Marked as registered." };
}

export async function deleteProperty(formData: FormData) {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("properties").select("landlord_id").eq("id", id).single();
  if (!data) redirect("/dashboard");
  // Files first: storage access is checked against the property, so once the
  // row is gone nobody could delete them. Deleting the row cascades to the
  // certificate and transaction rows.
  await removePropertyFiles(supabase, id);
  await supabase.from("properties").delete().eq("id", id);
  redirect(`/landlords/${data.landlord_id}`);
}

/**
 * Removes every file stored for a property. Objects live under
 * '<property_id>/', so listing the folder also catches uploads whose
 * certificate or transaction was never saved.
 */
async function removePropertyFiles(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, propertyId: string) {
  const bucket = supabase.storage.from("documents");
  const pageSize = 100;
  for (;;) {
    // Always read the first page: each pass deletes what the last one listed.
    const { data: objects, error } = await bucket.list(propertyId, { limit: pageSize });
    if (error) throw new Error("Could not list the property's documents");
    if (!objects?.length) return;
    const { data: removed, error: removeError } = await bucket.remove(objects.map((o) => `${propertyId}/${o.name}`));
    // Storage reports success with nothing removed when access is denied;
    // stop rather than list the same objects forever.
    if (removeError || !removed?.length) throw new Error("Could not delete the property's documents");
    if (objects.length < pageSize) return;
  }
}
