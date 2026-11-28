import "server-only";
import { notFound } from "next/navigation";
import { getRegions, type CertificateRow, type LandlordRow, type PropertyRow } from "@/lib/data";
import { CERTIFICATE_LABELS } from "@/lib/domain/certificates";
import { REGISTRATION_FIELDS, registrationChecklist } from "@/lib/domain/registration";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type DataPack = Awaited<ReturnType<typeof buildDataPack>>;

/**
 * Everything the landlord needs to type into GOV.UK, in the order the
 * service asks for it. The app never submits on the landlord's behalf.
 */
export async function buildDataPack(propertyId: string) {
  const supabase = await createSupabaseServerClient();
  const [{ data }, regions] = await Promise.all([
    supabase
      .from("properties")
      .select("*, landlord:landlords(*), certificates(*)")
      .eq("id", propertyId)
      .maybeSingle<PropertyRow & { landlord: LandlordRow; certificates: CertificateRow[] }>(),
    getRegions(),
  ]);
  if (!data) notFound();
  const { landlord, certificates, ...property } = data;
  const region = property.region_id ? (regions.get(property.region_id) ?? null) : null;

  const value = (owner: "landlord" | "property", key: string) => {
    const source = (owner === "landlord" ? landlord : property) as Record<string, unknown>;
    const v = source[key];
    return v === null || v === undefined || v === "" ? null : String(v);
  };

  const fields = REGISTRATION_FIELDS.map((f) => ({ section: f.owner, label: f.label, value: value(f.owner, f.key) }));
  const confirmed = certificates
    .filter((c) => c.status === "confirmed")
    .map((c) => ({
      type: CERTIFICATE_LABELS[c.type],
      number: c.certificate_number,
      issued_on: c.issued_on,
      expires_on: c.expires_on,
      epc_rating: c.epc_rating,
    }));

  return {
    property: { id: property.id, address: [property.address_line1, property.address_line2, property.town, property.postcode].filter(Boolean).join(", ") },
    landlord: { id: landlord.id, name: landlord.full_name },
    region: region ? { name: region.name, opens_on: region.opens_on, deadline: region.deadline } : null,
    fields,
    certificates: confirmed,
    missing: registrationChecklist({ landlord, property }).filter((i) => !i.done).map((i) => i.label),
  };
}
