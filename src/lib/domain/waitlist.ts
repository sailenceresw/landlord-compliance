import { z } from "zod";

export const WAITLIST_ROLES = {
  agent: "Letting agent",
  accountant: "Accountant",
  landlord: "Landlord",
} as const;

export type WaitlistRole = keyof typeof WAITLIST_ROLES;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

const WaitlistSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(120),
  email: z.email("Enter a valid email address.").max(254),
  role: z.enum(Object.keys(WAITLIST_ROLES) as [WaitlistRole, ...WaitlistRole[]], "Choose who you are."),
  organisation: optionalText(160),
  portfolio_size: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 100000) {
        ctx.addIssue({ code: "custom", message: "Enter a whole number." });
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
  | { kind: "invalid"; error: string };

/**
 * Validates a waitlist form. A filled-in "website" field is a honeypot that
 * people never see, so anything that fills it is treated as a bot and quietly
 * ignored.
 */
export function parseWaitlist(form: FormData): WaitlistParse {
  if (String(form.get("website") ?? "").trim() !== "") return { kind: "bot" };

  const parsed = WaitlistSchema.safeParse({
    name: String(form.get("name") ?? ""),
    email: String(form.get("email") ?? "").trim().toLowerCase(),
    role: String(form.get("role") ?? ""),
    organisation: String(form.get("organisation") ?? ""),
    portfolio_size: String(form.get("portfolio_size") ?? ""),
    wants_pilot: form.get("wants_pilot") === "on",
    note: String(form.get("note") ?? ""),
  });
  if (!parsed.success) return { kind: "invalid", error: parsed.error.issues[0]?.message ?? "Check the form." };
  return { kind: "ok", entry: parsed.data };
}
