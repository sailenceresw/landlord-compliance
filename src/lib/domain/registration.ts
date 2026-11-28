/**
 * The fields the Register your rental property service asks for, as far as
 * the published guidance describes them. Kept as configuration so the wizard
 * and the data pack change in one place when the final regulations land.
 *
 * Source: GOV.UK "Register your rental property service" landlord guidance,
 * checked 27 Nov 2026. Fields marked `required: false` are asked for where
 * they apply.
 */

export type FieldOwner = "landlord" | "property";

export type RegistrationField = {
  key: string;
  owner: FieldOwner;
  label: string;
  required: boolean | ((ctx: FieldContext) => boolean);
  help?: string;
};

export type LandlordRecord = {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  correspondence_address: string | null;
  is_company: boolean;
  company_number: string | null;
};

export type PropertyRecord = {
  address_line1: string | null;
  town: string | null;
  postcode: string | null;
  property_type: string | null;
  bedrooms: number | null;
  is_hmo: boolean;
  has_gas: boolean;
  tenancy_type: string | null;
  tenancy_start: string | null;
};

export type FieldContext = { landlord: LandlordRecord; property: PropertyRecord };

export const REGISTRATION_FIELDS: readonly RegistrationField[] = [
  { key: "full_name", owner: "landlord", label: "Landlord's full legal name", required: true },
  { key: "email", owner: "landlord", label: "Email address", required: true },
  { key: "phone", owner: "landlord", label: "Phone number", required: true },
  {
    key: "correspondence_address",
    owner: "landlord",
    label: "Address for correspondence",
    required: true,
    help: "Where official letters about the property should go.",
  },
  {
    key: "company_number",
    owner: "landlord",
    label: "Companies House number",
    required: ({ landlord }) => landlord.is_company,
  },
  { key: "address_line1", owner: "property", label: "Property address", required: true },
  { key: "town", owner: "property", label: "Town or city", required: true },
  { key: "postcode", owner: "property", label: "Postcode", required: true },
  { key: "property_type", owner: "property", label: "Type of property", required: true },
  { key: "bedrooms", owner: "property", label: "Number of bedrooms", required: true },
  { key: "tenancy_type", owner: "property", label: "Type of tenancy", required: true },
  { key: "tenancy_start", owner: "property", label: "Current tenancy start date", required: true },
];

export const PROPERTY_TYPES = ["House", "Flat", "Maisonette", "Bungalow", "Room in shared house", "Other"] as const;
export const TENANCY_TYPES = [
  "Assured periodic tenancy",
  "Regulated tenancy",
  "Lodger or licence",
  "Vacant",
] as const;

export type ChecklistItem = { key: string; owner: FieldOwner; label: string; done: boolean; help?: string };

function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
}

export function registrationChecklist(ctx: FieldContext): ChecklistItem[] {
  return REGISTRATION_FIELDS.filter((f) => (typeof f.required === "function" ? f.required(ctx) : f.required)).map(
    (f) => {
      const source = f.owner === "landlord" ? ctx.landlord : ctx.property;
      return {
        key: f.key,
        owner: f.owner,
        label: f.label,
        help: f.help,
        done: isFilled((source as Record<string, unknown>)[f.key]),
      };
    },
  );
}

export function isReadyToRegister(ctx: FieldContext): boolean {
  return registrationChecklist(ctx).every((item) => item.done);
}
