"use server";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import type { ActionState } from "@/components/action-form";
import { parseWaitlist, waitlistValues, type WaitlistValues } from "@/lib/domain/waitlist";
import { env } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type WaitlistState =
  | (NonNullable<ActionState> & {
      values?: WaitlistValues;
      /** True only for a genuinely new sign-up: never for bots or repeats. */
      joined?: boolean;
    })
  | undefined;

const THANKS: WaitlistState = { message: "Thanks, you're on the list. We'll be in touch about the pilot." };

/** Postgres check_violation: the database refused a value the form allowed. */
const CHECK_VIOLATION = "23514";

/**
 * A keyed one-way hash of the visitor's IP address, used only to rate-limit
 * sign-ups. The raw address is never stored. The key is a server-only secret,
 * so the hash cannot be reversed by trying every address.
 */
async function ipHash(): Promise<string | null> {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!ip) return null;
  return createHmac("sha256", env.supabaseSecretKey()).update(`waitlist:${ip}`).digest("hex");
}

export async function joinWaitlist(_: WaitlistState, formData: FormData): Promise<WaitlistState> {
  const result = parseWaitlist(formData);
  if (result.kind === "invalid") return { error: result.error, values: result.values };
  if (result.kind === "bot") {
    // Same reply as a real sign-up, so bots learn nothing. Logged so a trap
    // that catches real people would show up.
    console.warn("waitlist: honeypot filled, ignoring submission");
    return THANKS;
  }

  const e = result.entry;
  // The waitlist is closed to the public API; only this server writes to it.
  const { data, error } = await createSupabaseAdminClient().rpc("join_waitlist", {
    p_email: e.email,
    p_name: e.name,
    p_role: e.role,
    p_organisation: e.organisation,
    p_portfolio_size: e.portfolio_size,
    p_wants_pilot: e.wants_pilot,
    p_note: e.note,
    p_ip_hash: await ipHash(),
  });

  if (error) {
    console.error("waitlist: join failed", error.code, error.message);
    const message =
      error.code === CHECK_VIOLATION
        ? "Check your details and try again."
        : "We could not save that. Please try again in a minute.";
    return { error: message, values: waitlistValues(formData) };
  }
  if (data === "throttled") {
    return { error: "Too many sign-ups from your connection. Please try again later.", values: waitlistValues(formData) };
  }
  // New and repeat sign-ups see the same reply, so the form cannot reveal who
  // is already on the list. Only the analytics flag differs, so the sign-up
  // count is not inflated by repeats.
  return data === "joined" ? { ...THANKS, joined: true } : THANKS;
}
