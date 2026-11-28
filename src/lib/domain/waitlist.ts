import { z } from "zod";

export const WAITLIST_ROLES = {
  agent: "Letting agent",
  accountant: "Accountant",
  landlord: "Landlord",
} as const;

export type WaitlistRole = keyof typeof WAITLIST_ROLES;

/**
 * Name of the hidden honeypot field. Deliberately meaningless so browsers and
 * password managers never autofill it (names like "website" or "url" get
 * autofilled, which would drop real people as bots).
 */
export const HONEYPOT_FIELD = "hp_leave_blank";

/** The visible fields, as typed, so a form can be refilled after an error. */
export const WAITLIST_FIELDS = ["name", "email", "role", "organisation", "portfolio_size", "note", "wants_pilot"] as const;
export type WaitlistValues = Partial<Record<(typeof WAITLIST_FIELDS)[number], string>>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

const WaitlistSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(120, "Keep your name under 120 characters."),
  email: z.email("Enter a valid email address.").max(254, "Enter a shorter email address."),
  role: z.enum(Object.keys(WAITLIST_ROLES) as [WaitlistRole, ...WaitlistRole[]], "Choose who you are."),
  organisation: optionalText(160),
  portfolio_size: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      // Digits only: Number() would also accept "1e3" or "0x10".
      if (!/^\d+$/.test(v)) {
        ctx.addIssue({ code: "custom", message: "Enter a whole number." });
        return z.NEVER;
      }
      const n = Number(v);
      if (n > 100000) {
        ctx.addIssue({ code: "custom", message: "Enter a number up to 100,000." });
        return z.NEVER;
      }
      return n;
    }),
  wants_pilot: z.boolean(),
  note: optionalText(1000),
});

export type WaitlistEntry = z.output<typeof WaitlistSchema>;

export type WaitlistParse =
  | { kind: "ok"; entry: WaitlistEntry }
  | { kind: "bot" }
  | { kind: "invalid"; error: string; values: WaitlistValues };

export function waitlistValues(form: FormData): WaitlistValues {
  const values: WaitlistValues = {};
  for (const field of WAITLIST_FIELDS) {
    const v = form.get(field);
    if (typeof v === "string") values[field] = v.slice(0, 1000);
  }
  return values;
}

/**
 * Validates a waitlist form. A filled-in honeypot field is one people never
 * see, so anything that fills it is treated as a bot.
 */
export function parseWaitlist(form: FormData): WaitlistParse {
  if (String(form.get(HONEYPOT_FIELD) ?? "").trim() !== "") return { kind: "bot" };

  const parsed = WaitlistSchema.safeParse({
    name: String(form.get("name") ?? ""),
    email: String(form.get("email") ?? "").trim().toLowerCase(),
    role: String(form.get("role") ?? ""),
    organisation: String(form.get("organisation") ?? ""),
    portfolio_size: String(form.get("portfolio_size") ?? ""),
    wants_pilot: form.get("wants_pilot") === "on",
    note: String(form.get("note") ?? ""),
  });
  if (!parsed.success) {
    return {
      kind: "invalid",
      error: parsed.error.issues[0]?.message ?? "Check the form.",
      values: waitlistValues(form),
    };
  }
  return { kind: "ok", entry: parsed.data };
}
