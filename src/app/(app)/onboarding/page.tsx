import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { getSession } from "@/lib/data";
import { createOrganisation } from "../actions/onboarding";

export const metadata: Metadata = { title: "Set up" };

export default async function OnboardingPage() {
  const session = await getSession();
  if (session.organisation || session.ownLandlordIds.length > 0) redirect("/dashboard");

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Set up your account" description="One question, then you can add properties." />
      <Card>
        <ActionForm action={createOrganisation} submitLabel="Continue">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-zinc-800">Who are you?</legend>
            {[
              ["agent", "Letting agent or property manager", "Manage many landlords and chase them before deadlines"],
              ["accountant", "Accountant or bookkeeper", "Collect landlords' quarterly figures for Making Tax Digital"],
              ["landlord", "Landlord", "Manage your own properties"],
            ].map(([value, title, body], i) => (
              <label key={value} className="flex cursor-pointer gap-3 rounded-md border border-zinc-200 p-3 has-checked:border-emerald-700 has-checked:bg-emerald-50">
                <input type="radio" name="type" value={value} defaultChecked={i === 0} className="mt-1" />
                <span>
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="block text-xs text-zinc-600">{body}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <Field label="Business or your name" name="name">
            <Input name="name" required minLength={2} maxLength={120} autoComplete="organization" />
          </Field>
        </ActionForm>
      </Card>
    </div>
  );
}
