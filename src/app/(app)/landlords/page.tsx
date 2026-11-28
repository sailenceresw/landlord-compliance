import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { LevelBadge } from "@/components/compliance-badges";
import { LandlordFields } from "@/components/landlord-fields";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { listPropertySummaries, requireWorkspace, type LandlordRow } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createLandlord } from "../actions/landlords";

export const metadata: Metadata = { title: "Landlords" };

export default async function LandlordsPage() {
  const session = await requireWorkspace();
  const supabase = await createSupabaseServerClient();
  const [{ data }, properties] = await Promise.all([
    supabase.from("landlords").select("*").order("full_name"),
    listPropertySummaries(),
  ]);
  const landlords = (data ?? []) as LandlordRow[];

  return (
    <>
      <PageHeader title="Landlords" description={`${landlords.length} on your books`} />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {landlords.length === 0 ? (
            <EmptyState title="No landlords yet">Add your first landlord with the form.</EmptyState>
          ) : (
            landlords.map((l) => {
              const own = properties.filter((p) => p.landlord_id === l.id);
              const worst = [...own].sort((a, b) => a.compliance.score - b.compliance.score)[0];
              return (
                <Link key={l.id} href={`/landlords/${l.id}`} className="block">
                  <Card className="flex items-center justify-between hover:border-zinc-300">
                    <div>
                      <p className="font-medium">{l.full_name}</p>
                      <p className="text-sm text-zinc-600">
                        {own.length} propert{own.length === 1 ? "y" : "ies"}
                        {l.email ? ` · ${l.email}` : " · no email"}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {l.user_id ? <Badge tone="green">Has login</Badge> : null}
                      {worst ? <LevelBadge result={worst.compliance} /> : <Badge>No properties</Badge>}
                    </div>
                  </Card>
                </Link>
              );
            })
          )}
        </div>
        {session.organisation && session.organisation.type !== "landlord" ? (
          <Card>
            <h2 className="mb-4 font-medium">Add a landlord</h2>
            <ActionForm action={createLandlord} submitLabel="Add landlord">
              <LandlordFields />
            </ActionForm>
          </Card>
        ) : null}
      </div>
    </>
  );
}
