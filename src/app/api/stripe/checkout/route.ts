import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/data";
import { env } from "@/lib/env";
import { getStripe } from "@/lib/stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Starts a Stripe Checkout subscription. Agents and accountants pay per
 * landlord (quantity = landlords on their books); landlords pay one monthly
 * price.
 */
export async function POST(request: NextRequest) {
  const session = await getSession();
  const org = session.organisation;
  if (!org) return NextResponse.redirect(new URL("/settings", request.url), 303);

  const supabase = await createSupabaseServerClient();
  const { count } = await supabase.from("landlords").select("id", { count: "exact", head: true });
  const isLandlord = org.type === "landlord";

  const checkout = await getStripe().checkout.sessions.create({
    mode: "subscription",
    customer_email: session.email || undefined,
    client_reference_id: org.id,
    metadata: { organisation_id: org.id },
    subscription_data: { metadata: { organisation_id: org.id } },
    line_items: [
      {
        price: env.stripePrice(isLandlord ? "landlord" : "agent"),
        quantity: isLandlord ? 1 : Math.max(1, count ?? 1),
      },
    ],
    success_url: `${env.siteUrl()}/settings?billing=success`,
    cancel_url: `${env.siteUrl()}/settings`,
  });
  return NextResponse.redirect(checkout.url!, 303);
}
