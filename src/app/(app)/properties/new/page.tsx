import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { PropertyFields } from "@/components/property-fields";
import { Card, EmptyState, Field, PageHeader, Select } from "@/components/ui";
import { requireWorkspace } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createProperty } from "../../actions/properties";

export const metadata: Metadata = { title: "Add property" };

export default async function NewPropertyPage({ searchParams }: PageProps<"/properties/new">) {
  await requireWorkspace();
  const { landlord } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: landlords } = await supabase.from("landlords").select("id, full_name").order("full_name");

  if (!landlords?.length) {
    return <EmptyState title="Add a landlord first">Every property belongs to a landlord.</EmptyState>;
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add a property" description="We use the postcode to find the registration deadline." />
      <Card>
        <ActionForm action={createProperty} submitLabel="Add property">
          <Field label="Landlord" name="landlord_id">
            <Select name="landlord_id" defaultValue={typeof landlord === "string" ? landlord : landlords[0].id}>
              {landlords.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name}
                </option>
              ))}
            </Select>
          </Field>
          <PropertyFields />
        </ActionForm>
      </Card>
    </div>
  );
}
