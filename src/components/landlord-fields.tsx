import type { LandlordRow } from "@/lib/data";
import { Checkbox, Field, Input, Textarea } from "./ui";

export function LandlordFields({ landlord }: { landlord?: LandlordRow }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Full legal name" name="full_name">
        <Input name="full_name" defaultValue={landlord?.full_name} required />
      </Field>
      <Field label="Email" name="email" help="Used for reminders and the landlord's own login.">
        <Input name="email" type="email" defaultValue={landlord?.email ?? ""} />
      </Field>
      <Field label="Phone" name="phone">
        <Input name="phone" type="tel" defaultValue={landlord?.phone ?? ""} />
      </Field>
      <Field label="Companies House number" name="company_number" help="Only if the landlord is a company.">
        <Input name="company_number" defaultValue={landlord?.company_number ?? ""} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Address for correspondence" name="correspondence_address">
          <Textarea name="correspondence_address" defaultValue={landlord?.correspondence_address ?? ""} />
        </Field>
      </div>
      <Checkbox name="is_company" label="The landlord is a company" defaultChecked={landlord?.is_company} />
    </div>
  );
}
