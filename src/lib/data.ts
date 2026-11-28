import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { assessCompliance, type ComplianceResult } from "@/lib/domain/compliance";
import type { CertificateType } from "@/lib/domain/certificates";
import { todayInLondon } from "@/lib/domain/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Row shapes, matching supabase/migrations. Kept by hand to avoid a codegen
// step; update alongside any migration.
export type OrganisationType = "agent" | "accountant" | "landlord";
export type RegistrationStatus = "not_started" | "in_progress" | "ready" | "registered";

export type Organisation = { id: string; name: string; type: OrganisationType; plan: string };

export type RegionRow = { id: string; name: string; opens_on: string; deadline: string };

export type LandlordRow = {
  id: string;
  organisation_id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  correspondence_address: string | null;
  is_company: boolean;
  company_number: string | null;
  registration_status: RegistrationStatus;
  created_at: string;
};

export type PropertyRow = {
  id: string;
  landlord_id: string;
  address_line1: string;
  address_line2: string | null;
  town: string | null;
  postcode: string;
  region_id: string | null;
  property_type: string | null;
  bedrooms: number | null;
  has_gas: boolean;
  is_hmo: boolean;
  tenancy_type: string | null;
  tenancy_start: string | null;
  registration_status: RegistrationStatus;
  registration_number: string | null;
  registered_on: string | null;
};

export type CertificateRow = {
  id: string;
  property_id: string;
  type: CertificateType;
  status: "pending_review" | "confirmed" | "rejected";
  issued_on: string | null;
  expires_on: string | null;
  certificate_number: string | null;
  epc_rating: string | null;
  file_path: string;
  file_name: string | null;
  ai_json: unknown;
  confirmed_at: string | null;
  created_at: string;
};

export type TransactionRow = {
  id: string;
  property_id: string;
  kind: "income" | "expense";
  occurred_on: string;
  amount_pence: number;
  category: string;
  description: string | null;
  tax_quarter: string;
  receipt_path: string | null;
  created_at: string;
};

export type Session = {
  userId: string;
  email: string;
  organisation: Organisation | null;
  /** Landlord records the user is the landlord for (invited or self-serve). */
  ownLandlordIds: string[];
};

/** The signed-in user and their organisation. Redirects to /login if signed out. */
export const getSession = cache(async (): Promise<Session> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");

  const [{ data: memberships }, { data: own }] = await Promise.all([
    supabase
      .from("memberships")
      .select("role, organisations(id, name, type, plan)")
      .eq("user_id", claims.sub)
      .order("created_at")
      .limit(1),
    supabase.from("landlords").select("id").eq("user_id", claims.sub),
  ]);

  const organisation = (memberships?.[0]?.organisations as unknown as Organisation | undefined) ?? null;
  return {
    userId: claims.sub,
    email: (claims.email as string | undefined) ?? "",
    organisation,
    ownLandlordIds: (own ?? []).map((r) => r.id as string),
  };
});

/** Like getSession, but sends users without an organisation or landlord link to onboarding. */
export async function requireWorkspace(): Promise<Session> {
  const session = await getSession();
  if (!session.organisation && session.ownLandlordIds.length === 0) redirect("/onboarding");
  return session;
}

export const getRegions = cache(async (): Promise<Map<string, RegionRow>> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("regions").select("*").order("opens_on");
  if (error) throw error;
  return new Map((data as RegionRow[]).map((r) => [r.id, r]));
});

export type PropertySummary = PropertyRow & {
  landlord: LandlordRow;
  region: RegionRow | null;
  compliance: ComplianceResult;
};

/**
 * Every property the user can see, with its compliance score. Row-level
 * security does the scoping; this just joins and scores.
 */
export async function listPropertySummaries(filter?: { landlordId?: string }): Promise<PropertySummary[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("properties")
    .select("*, landlord:landlords(*), certificates(type, expires_on, epc_rating, status)")
    .order("created_at", { ascending: false });
  if (filter?.landlordId) query = query.eq("landlord_id", filter.landlordId);

  const [{ data, error }, regions] = await Promise.all([query, getRegions()]);
  if (error) throw error;
  const today = todayInLondon();

  type Joined = PropertyRow & {
    landlord: LandlordRow;
    certificates: Pick<CertificateRow, "type" | "expires_on" | "epc_rating" | "status">[];
  };

  return (data as Joined[]).map(({ certificates, ...row }) => {
    const region = row.region_id ? (regions.get(row.region_id) ?? null) : null;
    return {
      ...row,
      region,
      compliance: scoreProperty(row, row.landlord, region, certificates, today),
    };
  });
}

export function scoreProperty(
  property: PropertyRow,
  landlord: LandlordRow,
  region: RegionRow | null,
  certificates: Pick<CertificateRow, "type" | "expires_on" | "epc_rating" | "status">[],
  today = todayInLondon(),
): ComplianceResult {
  return assessCompliance({
    landlord,
    property,
    registrationStatus: property.registration_status,
    region: region ? { opensOn: region.opens_on, deadline: region.deadline } : null,
    // Only certificates a person has confirmed count. AI suggestions do not.
    certificates: certificates.filter((c) => c.status === "confirmed"),
    today,
  });
}

/** Writes an explicit audit event (document viewed, pack downloaded, email sent). */
export async function logEvent(action: string, table: string, recordId: string, detail?: Record<string, unknown>) {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("log_event", {
    p_action: action,
    p_table: table,
    p_record: recordId,
    p_detail: detail ?? null,
  });
  if (error) console.error("audit log_event failed", error);
}
