import type { Metadata } from "next";
import { Badge, Button, Card, PageHeader } from "@/components/ui";
import { requireWorkspace } from "@/lib/data";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const [session, query] = await Promise.all([requireWorkspace(), searchParams]);
  const org = session.organisation;
  const billingReady = Boolean(process.env.STRIPE_SECRET_KEY);

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Settings" />
      {query.billing === "success" ? (
        <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Thanks. Your plan is active.
        </p>
      ) : null}
      <Card>
        <h2 className="font-medium">Account</h2>
        <dl className="mt-3 grid grid-cols-[140px_1fr] gap-y-2 text-sm">
          <dt className="text-zinc-600">Signed in as</dt>
          <dd>{session.email}</dd>
          <dt className="text-zinc-600">Organisation</dt>
          <dd>{org?.name ?? "Invited landlord"}</dd>
          <dt className="text-zinc-600">Type</dt>
          <dd className="capitalize">{org?.type ?? "landlord"}</dd>
        </dl>
      </Card>
      {org ? (
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Plan</h2>
            <Badge tone={org.plan === "free" ? "grey" : "green"}>{org.plan}</Badge>
          </div>
          <p className="mt-2 text-sm text-zinc-600">
            {org.type === "landlord"
              ? "Free for one property. The monthly plan covers unlimited properties, reminders and exports."
              : "Billed per landlord on your books each month."}
          </p>
          {org.plan === "free" ? (
            <form action="/api/stripe/checkout" method="post" className="mt-4">
              <Button type="submit" disabled={!billingReady}>
                {billingReady ? "Upgrade" : "Billing not configured"}
              </Button>
            </form>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
