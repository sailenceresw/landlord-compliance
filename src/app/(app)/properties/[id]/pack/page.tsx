import type { Metadata } from "next";
import Link from "next/link";
import { Badge, ButtonLink, Card, PageHeader } from "@/components/ui";
import { logEvent, requireWorkspace } from "@/lib/data";
import { formatUkDate } from "@/lib/domain/dates";
import { buildDataPack } from "@/lib/pack";

export const metadata: Metadata = { title: "Registration data pack" };

export default async function DataPackPage({ params }: PageProps<"/properties/[id]/pack">) {
  const { id } = await params;
  await requireWorkspace();
  const pack = await buildDataPack(id);
  await logEvent("datapack.viewed", "properties", id);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex items-center justify-between">
        <Link href={`/properties/${id}`} className="text-sm text-zinc-600 underline">
          Back to property
        </Link>
        <div className="flex gap-2">
          <ButtonLink href={`/api/pack/${id}`} variant="secondary">
            Download JSON
          </ButtonLink>
          <ButtonLink href="https://www.gov.uk/" target="_blank" rel="noreferrer">
            Open GOV.UK
          </ButtonLink>
        </div>
      </div>
      <PageHeader
        title="Registration data pack"
        description={`${pack.property.address}. For ${pack.landlord.name} to enter on the Register your rental property service.`}
      />
      {pack.missing.length > 0 ? (
        <Card className="mb-6 border-amber-200 bg-amber-50">
          <p className="font-medium text-amber-900">Still missing</p>
          <ul className="mt-1 list-inside list-disc text-sm text-amber-900">
            {pack.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Card>
      ) : (
        <p className="mb-6">
          <Badge tone="green">Complete: ready to register</Badge>
        </p>
      )}
      {pack.region ? (
        <p className="mb-6 text-sm text-zinc-700">
          Region: {pack.region.name}. Opens {formatUkDate(pack.region.opens_on)}, deadline{" "}
          <strong>{formatUkDate(pack.region.deadline)}</strong>.
        </p>
      ) : null}
      {(["landlord", "property"] as const).map((section) => (
        <Card key={section} className="mb-6">
          <h2 className="mb-3 font-medium">{section === "landlord" ? "Landlord" : "Property"}</h2>
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-x-6 gap-y-2 text-sm">
            {pack.fields
              .filter((f) => f.section === section)
              .map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-zinc-600">{f.label}</dt>
                  <dd className={f.value ? "font-medium" : "text-amber-800"}>{f.value ?? "Not provided"}</dd>
                </div>
              ))}
          </dl>
        </Card>
      ))}
      <Card>
        <h2 className="mb-3 font-medium">Safety certificates</h2>
        {pack.certificates.length === 0 ? (
          <p className="text-sm text-zinc-600">No confirmed certificates yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-zinc-600">
              <tr>
                <th className="py-1 font-medium">Type</th>
                <th className="py-1 font-medium">Number</th>
                <th className="py-1 font-medium">Issued</th>
                <th className="py-1 font-medium">Expires</th>
              </tr>
            </thead>
            <tbody>
              {pack.certificates.map((c, i) => (
                <tr key={i} className="border-t border-zinc-100">
                  <td className="py-1">
                    {c.type}
                    {c.epc_rating ? ` (band ${c.epc_rating})` : ""}
                  </td>
                  <td className="py-1">{c.number ?? "—"}</td>
                  <td className="py-1">{formatUkDate(c.issued_on)}</td>
                  <td className="py-1">{formatUkDate(c.expires_on)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
