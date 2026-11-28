"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/action-form";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const Schema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(120),
  type: z.enum(["agent", "accountant", "landlord"]),
});

export async function createOrganisation(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = Schema.safeParse({ name: formData.get("name"), type: formData.get("type") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("create_organisation", { p_name: parsed.data.name, p_type: parsed.data.type });
  if (error) return { error: "Could not create your account. Please try again." };
  redirect(parsed.data.type === "landlord" ? "/dashboard" : "/landlords");
}
