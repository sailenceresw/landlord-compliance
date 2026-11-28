import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { LevelBadge, RegistrationBadge } from "@/components/compliance-badges";
import { LandlordFields } from "@/components/landlord-fields";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { listPropertySummaries, requireWorkspace, type LandlordRow } from "@/lib/data";
import { formatUkDate } from "@/lib/domain/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { inviteLandlord, updateLandlord } from "../../actions/landlords";

export const metadata: Metadata = { title: "Landlord" };

export default async function LandlordPage({ params }: PageProps<"/landlords/[id]">) {
  const { id } = await params;
  const session = await requireWorkspace();
  const supabase = await createSupabaseServerClient();
  const { data: landlord } = await supabase.from("landlords").select("*").eq("id", id).maybeSingle<LandlordRow>();
  if (!landlord) notFound();
  const properties = await listPropertySummaries({ landlordId: id });
  const isOrgMember = session.organisation?.id === landlord.organisation_id;

  return (
    <>
      <PageHeader
        title={landlord.full_name}
        description={landlord.email ?? "No email on file"}
        actions={<ButtonLink href={`/properties/new?landlord=${landlord.id}`}>Add property</ButtonLink>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="space-y-3">
          <h2 className="font-medium">Properties</h2>
          {properties.length === 0 ? (
            <EmptyState title="No properties yet">Add the first property to see its registration deadline.</EmptyState>
          ) : (
            properties.map((p) => (
              <Link key={p.id} href={`/properties/${p.id}`} className="block">
                <Card className="flex items-center justify-between hover:border-zinc-300">
                  <div>
                    <p className="font-medium">{p.address_line1}</p>
                    <p className="text-sm text-zinc-600">
                      {p.postcode}
                      {p.region ? ` · ${p.region.name}, deadline ${formatUkDate(p.region.deadline)}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <RegistrationBadge status={p.compliance.registration} />
                    <LevelBadge result={p.compliance} />
                  </div>
                </Card>
              </Link>
            ))
          )}
        </section>
        <div className="space-y-6">
          <Card>
            <h2 className="mb-4 font-medium">Landlord details</h2>
            <ActionForm action={updateLandlord} submitLabel="Save details">
              <input type="hidden" name="id" value={landlord.id} />
              <LandlordFields landlord={landlord} />
            </ActionForm>
          </Card>
          {isOrgMember && !landlord.user_id ? (
            <Card>
              <h2 className="font-medium">Give the landlord a login</h2>
              <p className="mb-4 mt-1 text-sm text-zinc-600">
                They can upload certificates and see their deadlines. They only see their own properties.
              </p>
              <ActionForm action={inviteLandlord} submitLabel="Send invite" pendingLabel="Sending…">
                <input type="hidden" name="id" value={landlord.id} />
              </ActionForm>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
