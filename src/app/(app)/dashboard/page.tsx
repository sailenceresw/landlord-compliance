import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { LevelBadge, RegistrationBadge } from "@/components/compliance-badges";
import { ButtonLink, Card, EmptyState, Field, PageHeader, Textarea } from "@/components/ui";
import { listPropertySummaries, requireWorkspace, type PropertySummary } from "@/lib/data";
import { formatUkDate } from "@/lib/domain/dates";
import { chaseLandlords } from "../actions/agent";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await requireWorkspace();
  const properties = await listPropertySummaries();
  const isAgent = session.organisation && session.organisation.type !== "landlord";

  const count = (level: string) => properties.filter((p) => p.compliance.level === level).length;
  const registered = properties.filter((p) => p.compliance.registration === "registered").length;

  // Group by region, earliest deadline first: this is the agent's work queue.
  const byRegion = new Map<string, PropertySummary[]>();
  for (const p of properties) {
    const key = p.region?.id ?? "none";
    byRegion.set(key, [...(byRegion.get(key) ?? []), p]);
  }
  const regionRows = [...byRegion.values()].sort((a, b) =>
    (a[0].region?.deadline ?? "9999").localeCompare(b[0].region?.deadline ?? "9999"),
  );

  // One row per landlord with their worst property, for the chase list.
  const landlords = new Map<string, { name: string; email: string | null; worst: PropertySummary; issues: number }>();
  for (const p of properties) {
    const current = landlords.get(p.landlord.id);
    const issues = (current?.issues ?? 0) + p.compliance.issues.length;
    const worst = !current || p.compliance.score < current.worst.compliance.score ? p : current.worst;
    landlords.set(p.landlord.id, { name: p.landlord.full_name, email: p.landlord.email, worst, issues });
  }
  const chaseList = [...landlords.entries()].filter(([, l]) => l.issues > 0).sort((a, b) => b[1].issues - a[1].issues);

  if (properties.length === 0) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <EmptyState title="No properties yet">
          <p>Add a property to see its registration deadline and what it needs.</p>
          <div className="mt-4">
            <ButtonLink href={isAgent ? "/landlords" : "/properties/new"}>{isAgent ? "Add a landlord" : "Add a property"}</ButtonLink>
          </div>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${properties.length} properties across ${landlords.size} landlord${landlords.size === 1 ? "" : "s"}`}
        actions={<ButtonLink href="/properties/new">Add property</ButtonLink>}
      />

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          ["Registered", `${registered} of ${properties.length}`],
          ["Compliant", count("compliant")],
          ["Action needed", count("action_needed")],
          ["At risk", count("at_risk")],
        ].map(([label, value]) => (
          <Card key={label}>
            <p className="text-sm text-zinc-600">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Registration by regional deadline</h2>
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="text-zinc-600">
              <tr>
                <th className="px-5 py-3 font-medium">Region</th>
                <th className="px-5 py-3 font-medium">Deadline</th>
                <th className="px-5 py-3 text-right font-medium">Registered</th>
                <th className="px-5 py-3 text-right font-medium">Ready to submit</th>
                <th className="px-5 py-3 text-right font-medium">Details missing</th>
              </tr>
            </thead>
            <tbody>
              {regionRows.map((rows) => {
                const r = rows[0].region;
                const n = (s: string) => rows.filter((p) => p.compliance.registration === s).length;
                return (
                  <tr key={r?.id ?? "none"} className="border-t border-zinc-100">
                    <td className="px-5 py-2">{r?.name ?? "Outside England"}</td>
                    <td className="px-5 py-2">{r ? formatUkDate(r.deadline) : "Not applicable"}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{n("registered")}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{n("ready")}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{n("incomplete")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </section>

      {isAgent && chaseList.length > 0 ? (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold">Chase landlords</h2>
          <Card>
            <ActionForm action={chaseLandlords} submitLabel="Send chase emails" pendingLabel="Sending…">
              <ul className="divide-y divide-zinc-100">
                {chaseList.map(([id, l]) => (
                  <li key={id} className="flex items-center gap-3 py-2 text-sm">
                    <input type="checkbox" name="landlord_ids" value={id} defaultChecked={Boolean(l.email)} disabled={!l.email} className="size-4" aria-label={`Chase ${l.name}`} />
                    <Link href={`/landlords/${id}`} className="font-medium hover:underline">
                      {l.name}
                    </Link>
                    <span className="text-zinc-600">
                      {l.issues} item{l.issues === 1 ? "" : "s"}
                      {l.email ? "" : " · no email on file"}
                    </span>
                    <span className="ml-auto">
                      <LevelBadge result={l.worst.compliance} />
                    </span>
                  </li>
                ))}
              </ul>
              <Field label="Note to include (optional)" name="note">
                <Textarea name="note" maxLength={500} placeholder="e.g. Your region's deadline is 14 March. Please send the gas certificate this week." />
              </Field>
            </ActionForm>
          </Card>
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 text-lg font-semibold">Properties</h2>
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="text-zinc-600">
              <tr>
                <th className="px-5 py-3 font-medium">Property</th>
                <th className="px-5 py-3 font-medium">Landlord</th>
                <th className="px-5 py-3 font-medium">Registration</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {[...properties]
                .sort((a, b) => a.compliance.score - b.compliance.score)
                .map((p) => (
                  <tr key={p.id} className="border-t border-zinc-100">
                    <td className="px-5 py-2">
                      <Link href={`/properties/${p.id}`} className="font-medium hover:underline">
                        {p.address_line1}
                      </Link>
                      <span className="block text-xs text-zinc-500">{p.postcode}</span>
                    </td>
                    <td className="px-5 py-2">{p.landlord.full_name}</td>
                    <td className="px-5 py-2">
                      <RegistrationBadge status={p.compliance.registration} />
                    </td>
                    <td className="px-5 py-2">
                      <LevelBadge result={p.compliance} />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Card>
      </section>
    </>
  );
}
