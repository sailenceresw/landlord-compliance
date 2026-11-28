import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { env } from "@/lib/env";
import { getStripe } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/** Keeps organisations.plan in step with Stripe. Signature is verified first. */
export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "missing signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await request.text(), signature, env.stripeWebhookSecret());
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  if (event.type === "checkout.session.completed") {
    const s = event.data.object;
    const orgId = s.metadata?.organisation_id;
    if (orgId) {
      await admin
        .from("organisations")
        .update({ plan: "paid", stripe_customer_id: typeof s.customer === "string" ? s.customer : null })
        .eq("id", orgId);
    }
  }

  if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object;
    const orgId = sub.metadata?.organisation_id;
    if (orgId) await admin.from("organisations").update({ plan: "free" }).eq("id", orgId);
  }

  return NextResponse.json({ received: true });
}
