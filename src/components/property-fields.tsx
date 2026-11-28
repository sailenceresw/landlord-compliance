import type { PropertyRow } from "@/lib/data";
import { PROPERTY_TYPES, TENANCY_TYPES } from "@/lib/domain/registration";
import { Checkbox, Field, Input, Select } from "./ui";

export function PropertyFields({ property }: { property?: PropertyRow }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="Address line 1" name="address_line1">
          <Input name="address_line1" defaultValue={property?.address_line1} required autoComplete="address-line1" />
        </Field>
      </div>
      <Field label="Address line 2" name="address_line2">
        <Input name="address_line2" defaultValue={property?.address_line2 ?? ""} autoComplete="address-line2" />
      </Field>
      <Field label="Town or city" name="town">
        <Input name="town" defaultValue={property?.town ?? ""} autoComplete="address-level2" />
      </Field>
      <Field label="Postcode" name="postcode" help="Sets the region and registration deadline.">
        <Input name="postcode" defaultValue={property?.postcode} required autoComplete="postal-code" />
      </Field>
      <Field label="Type of property" name="property_type">
        <Select name="property_type" defaultValue={property?.property_type ?? ""}>
          <option value="">Choose…</option>
          {PROPERTY_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
      </Field>
      <Field label="Bedrooms" name="bedrooms">
        <Input name="bedrooms" type="number" min={0} max={50} defaultValue={property?.bedrooms ?? ""} />
      </Field>
      <Field label="Type of tenancy" name="tenancy_type">
        <Select name="tenancy_type" defaultValue={property?.tenancy_type ?? ""}>
          <option value="">Choose…</option>
          {TENANCY_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
      </Field>
      <Field label="Current tenancy start date" name="tenancy_start">
        <Input name="tenancy_start" type="date" defaultValue={property?.tenancy_start ?? ""} />
      </Field>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Checkbox name="has_gas" label="Has a gas supply (needs a gas safety certificate)" defaultChecked={property?.has_gas ?? true} />
        <Checkbox name="is_hmo" label="House in multiple occupation (HMO)" defaultChecked={property?.is_hmo} />
        <Checkbox name="has_deposit" label="A deposit is taken (needs deposit protection)" defaultChecked={property?.has_deposit ?? true} />
      </div>
    </div>
  );
}
