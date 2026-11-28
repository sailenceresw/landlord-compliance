"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/action-form";
import { canExtract, extractCertificate, extractReceipt } from "@/lib/ai/extract";
import {
  CERTIFICATE_LABELS,
  CHECK_TYPES,
  COMPLIANCE_ITEMS,
  defaultExpiry,
  DOCUMENT_TYPES,
  type CertificateType,
} from "@/lib/domain/certificates";
import { isIsoDate, todayInLondon } from "@/lib/domain/dates";
import { isCategory, parseAmountToPence, taxQuarterFor } from "@/lib/domain/tax";
import { getSession } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

function validateFile(file: FormDataEntryValue | null): File | string {
  if (!(file instanceof File) || file.size === 0) return "Choose a file to upload.";
  if (file.size > MAX_BYTES) return "Files must be 10 MB or smaller.";
  if (!ALLOWED.includes(file.type)) return "Upload a photo (JPEG, PNG, WebP, HEIC) or a PDF.";
  return file;
}

/** Storage path: '<property_id>/<uuid>-<safe name>'. The first segment drives storage RLS. */
function storagePath(propertyId: string, fileName: string) {
  const safe = fileName.replace(/[^\w.-]+/g, "_").slice(-80) || "upload";
  return `${propertyId}/${crypto.randomUUID()}-${safe}`;
}

async function upload(propertyId: string, file: File) {
  const supabase = await createSupabaseServerClient();
  const path = storagePath(propertyId, file.name);
  const bytes = await file.arrayBuffer();
  const { error } = await supabase.storage.from("documents").upload(path, bytes, { contentType: file.type });
  if (error) throw new Error("Upload failed");
  return { supabase, path, bytes };
}

// ---------------------------------------------------------------------------
// Certificates: upload -> AI suggestion -> person confirms
// ---------------------------------------------------------------------------

export async function uploadCertificate(_: ActionState, formData: FormData): Promise<ActionState> {
  const propertyId = z.uuid().safeParse(formData.get("property_id"));
  if (!propertyId.success) return { error: "Unknown property." };
  const file = validateFile(formData.get("file"));
  if (typeof file === "string") return { error: file };

  let certId: string;
  try {
    const { supabase, path, bytes } = await upload(propertyId.data, file);

    // Read the document. If the model fails, the person types the details in.
    let suggestion = null;
    if (canExtract(file.type)) {
      try {
        suggestion = await extractCertificate(bytes, file.type);
      } catch (err) {
        console.error("certificate extraction failed", err);
      }
    }

    const { data, error } = await supabase
      .from("certificates")
      .insert({
        property_id: propertyId.data,
        file_path: path,
        file_name: file.name,
        status: "pending_review",
        type: suggestion?.type ?? "other",
        ai_json: suggestion,
      })
      .select("id")
      .single();
    if (error) throw error;
    certId = data.id;
  } catch {
    return { error: "We could not upload that file. Please try again." };
  }
  redirect(`/properties/${propertyId.data}/certificates/${certId}`);
}

const ConfirmSchema = z.object({
  id: z.uuid(),
  property_id: z.uuid(),
  type: z.enum(DOCUMENT_TYPES as [CertificateType, ...CertificateType[]]),
  issued_on: z.string().refine((v) => v === "" || isIsoDate(v), "Enter a valid issue date"),
  expires_on: z.string().refine((v) => v === "" || isIsoDate(v), "Enter a valid expiry date"),
  certificate_number: z.string().trim().max(80),
  epc_rating: z.string().trim().toUpperCase().refine((v) => v === "" || /^[A-G]$/.test(v), "EPC rating is A to G"),
});

export async function confirmCertificate(_: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  const parsed = ConfirmSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const issued = d.issued_on || null;
  const perTenancy = d.type !== "other" && COMPLIANCE_ITEMS[d.type].renewal === "tenancy";
  if (perTenancy && d.expires_on) {
    return { error: `${CERTIFICATE_LABELS[d.type]} lasts for the tenancy and has no expiry date. Leave "Expires on" blank.` };
  }
  const expires = perTenancy ? null : d.expires_on || defaultExpiry(d.type, issued);
  if (perTenancy && !issued) return { error: "Enter the date it was done." };
  if (!perTenancy && d.type !== "other" && !expires) return { error: "Enter the issue date or the expiry date." };
  if (issued && expires && expires <= issued) return { error: "The expiry date must be after the issue date." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("certificates")
    .update({
      type: d.type,
      issued_on: issued,
      expires_on: expires,
      certificate_number: d.certificate_number || null,
      epc_rating: d.type === "epc" ? d.epc_rating || null : null,
      status: "confirmed",
      confirmed_by: session.userId,
      confirmed_at: new Date().toISOString(),
    })
    .eq("id", d.id);
  if (error) return { error: "Could not save the certificate." };
  revalidatePath(`/properties/${d.property_id}`);
  redirect(`/properties/${d.property_id}#certificates`);
}

const CheckSchema = z.object({
  property_id: z.uuid(),
  type: z.enum(CHECK_TYPES as [CertificateType, ...CertificateType[]]),
  done_on: z.string().refine(isIsoDate, "Enter the date it was done"),
});

/**
 * Records a check that has no document: smoke and CO alarms, right to rent,
 * information given to the tenant. The person entering the date is the one
 * confirming it, so it is saved as confirmed. No file is ever stored, which
 * keeps tenants' ID documents out of the system.
 */
export async function recordCheck(_: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  const parsed = CheckSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.done_on > todayInLondon()) return { error: "The date cannot be in the future." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("certificates").insert({
    property_id: d.property_id,
    type: d.type,
    status: "confirmed",
    issued_on: d.done_on,
    file_path: null,
    confirmed_by: session.userId,
    confirmed_at: new Date().toISOString(),
  });
  if (error) return { error: "Could not save that check." };
  revalidatePath(`/properties/${d.property_id}`);
  return { message: "Saved." };
}

export async function rejectCertificate(formData: FormData) {
  const id = z.uuid().parse(formData.get("id"));
  const propertyId = z.uuid().parse(formData.get("property_id"));
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("certificates").select("file_path").eq("id", id).single();
  await supabase.from("certificates").delete().eq("id", id);
  if (data?.file_path) await supabase.storage.from("documents").remove([data.file_path]);
  redirect(`/properties/${propertyId}#certificates`);
}

// ---------------------------------------------------------------------------
// Receipts and income
// ---------------------------------------------------------------------------

/** Uploads a receipt, asks Claude for a suggestion, and opens a pre-filled form. */
export async function uploadReceipt(_: ActionState, formData: FormData): Promise<ActionState> {
  const propertyId = z.uuid().safeParse(formData.get("property_id"));
  if (!propertyId.success) return { error: "Unknown property." };
  const file = validateFile(formData.get("file"));
  if (typeof file === "string") return { error: file };

  let target: string;
  try {
    const { path, bytes } = await upload(propertyId.data, file);
    let suggestion = null;
    if (canExtract(file.type)) {
      try {
        suggestion = await extractReceipt(bytes, file.type);
      } catch (err) {
        console.error("receipt extraction failed", err);
      }
    }
    const params = new URLSearchParams({ receipt: path });
    if (suggestion) params.set("suggestion", JSON.stringify(suggestion));
    target = `/properties/${propertyId.data}/transactions/new?${params}`;
  } catch {
    return { error: "We could not upload that file. Please try again." };
  }
  redirect(target);
}

const TransactionSchema = z.object({
  property_id: z.uuid(),
  kind: z.enum(["income", "expense"]),
  category: z.string(),
  occurred_on: z.string().refine(isIsoDate, "Enter the date"),
  amount: z.string(),
  description: z.string().trim().max(200),
  receipt_path: z.string().max(300).optional(),
  ai_json: z.string().max(4000).optional(),
});

export async function createTransaction(_: ActionState, formData: FormData): Promise<ActionState> {
  const session = await getSession();
  const parsed = TransactionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  if (!isCategory(d.kind, d.category)) return { error: "Choose a category that matches income or expense." };
  const pence = parseAmountToPence(d.amount);
  if (!pence) return { error: "Enter an amount in pounds, for example 120.50." };
  // A receipt must belong to this property; the path prefix is what storage RLS checks.
  if (d.receipt_path && !d.receipt_path.startsWith(`${d.property_id}/`)) return { error: "Receipt does not match." };

  let aiJson: unknown = null;
  try {
    aiJson = d.ai_json ? JSON.parse(d.ai_json) : null;
  } catch {
    aiJson = null;
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("transactions").insert({
    property_id: d.property_id,
    kind: d.kind,
    category: d.category,
    occurred_on: d.occurred_on,
    amount_pence: pence,
    description: d.description || null,
    tax_quarter: taxQuarterFor(d.occurred_on).label,
    receipt_path: d.receipt_path || null,
    ai_json: aiJson,
    created_by: session.userId,
  });
  if (error) return { error: "Could not save." };
  revalidatePath(`/properties/${d.property_id}`);
  redirect(`/properties/${d.property_id}#money`);
}

export async function deleteTransaction(formData: FormData) {
  const id = z.uuid().parse(formData.get("id"));
  const propertyId = z.uuid().parse(formData.get("property_id"));
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("transactions").select("receipt_path").eq("id", id).single();
  const { error } = await supabase.from("transactions").delete().eq("id", id);
  // The property still exists, so storage access checks still pass here.
  if (!error && data?.receipt_path) await supabase.storage.from("documents").remove([data.receipt_path]);
  revalidatePath(`/properties/${propertyId}`);
}
