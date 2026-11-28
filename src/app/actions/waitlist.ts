"use server";

import type { ActionState } from "@/components/action-form";
import { parseWaitlist } from "@/lib/domain/waitlist";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const THANKS: ActionState = { message: "Thanks, you're on the list. We'll be in touch about the pilot." };

/** Postgres unique_violation: this email is already on the list. */
const ALREADY_SIGNED_UP = "23505";

export async function joinWaitlist(_: ActionState, formData: FormData): Promise<ActionState> {
  const result = parseWaitlist(formData);
  if (result.kind === "invalid") return { error: result.error };
  // Bots and repeat sign-ups get the same reply as everyone else, so the form
  // cannot be used to find out who is already on the list.
  if (result.kind === "bot") return THANKS;

  const supabase = await createSupabaseServerClient();
  // Insert only: the API cannot read the list back, so do not ask for the row.
  const { error } = await supabase.from("waitlist").insert(result.entry);
  if (error && error.code !== ALREADY_SIGNED_UP) {
    console.error("waitlist insert failed", error.code, error.message);
    return { error: "We could not save that. Please try again in a minute." };
  }
  return THANKS;
}
