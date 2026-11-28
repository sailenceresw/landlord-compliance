"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/action-form";
import { env } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Only allow redirects back into this app, never to another site. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

function callbackUrl(next: string) {
  return `${env.siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`;
}

export async function sendMagicLink(_: ActionState, formData: FormData): Promise<ActionState> {
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter a valid email address." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: callbackUrl(safeNext(formData.get("next"))) },
  });
  if (error) return { error: "We could not send the link. Try again in a minute." };
  return { message: `Check ${email.data} for a sign-in link.` };
}

export async function signInWithGoogle(formData: FormData) {
  // The button is hidden when Google is off, but the action is still reachable
  // (a direct post, or a tab opened before it was switched off). Show the
  // email sign-in rather than an error that suggests retrying.
  if (!env.googleAuthEnabled()) redirect("/login");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(safeNext(formData.get("next"))) },
  });
  if (error || !data.url) redirect("/login?error=google");
  redirect(data.url);
}
