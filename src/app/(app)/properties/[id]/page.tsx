import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { CertBadge, LevelBadge, RegistrationBadge } from "@/components/compliance-badges";
import { PropertyFields } from "@/components/property-fields";
import { Badge, ButtonLink, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import {
  getRegions,
  requireWorkspace,
  scoreProperty,
  type CertificateRow,
  type LandlordRow,
  type PropertyRow,
  type TransactionRow,
} from "@/lib/data";
import {
  CERTIFICATE_LABELS,
  certificateState,
  CHECK_TYPES,
  COMPLIANCE_ITEMS,
  isCheckType,
  isForCurrentTenancy,
  isPerTenancy,
  requiredCertificates,
} from "@/lib/domain/certificates";
import { formatUkDate, todayInLondon } from "@/lib/domain/dates";
import { registrationWindow } from "@/lib/domain/regions";
import { registrationChecklist } from "@/lib/domain/registration";
import { categoryLabel, formatPence, taxQuarterFor } from "@/lib/domain/tax";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  deleteTransaction,
  recordCheck,
  rejectCertificate,
  uploadCertificate,
  uploadReceipt,
} from "../../actions/documents";
import { markRegistered, updateProperty } from "../../actions/properties";

export const metadata: Metadata = { title: "Property" };

type Loaded = PropertyRow & {
  landlord: LandlordRow;
  certificates: CertificateRow[];
  transactions: TransactionRow[];
};

export default async function PropertyPage({ params }: PageProps<"/properties/[id]">) {
  const { id } = await params;
  await requireWorkspace();
  const supabase = await createSupabaseServerClient();
  const [{ data }, regions] = await Promise.all([
    supabase
      .from("properties")
      .select("*, landlord:landlords(*), certificates(*), transactions(*)")
      .eq("id", id)
      .order("created_at", { referencedTable: "certificates", ascending: false })
      .order("occurred_on", { referencedTable: "transactions", ascending: false })
      .maybeSingle<Loaded>(),
    getRegions(),
  ]);
  if (!data) notFound();

  const { landlord, certificates, transactions, ...property } = data;
  const today = todayInLondon();
  const region = property.region_id ? (regions.get(property.region_id) ?? null) : null;
  const compliance = scoreProperty(property, landlord, region, certificates, today);
  const checklist = registrationChecklist({ landlord, property });
  const window = region ? registrationWindow({ opensOn: region.opens_on, deadline: region.deadline }, today) : null;
  const quarter = taxQuarterFor(today);
  const quarterTx = transactions.filter((t) => t.tax_quarter === quarter.label);
  const income = quarterTx.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount_pence, 0);
  const expenses = quarterTx.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount_pence, 0);

  return (
    <>
      <PageHeader
        title={property.address_line1}
        description={
          <>
            {property.postcode} · <Link href={`/landlords/${landlord.id}`} className="underline">{landlord.full_name}</Link>
          </>
        }
        actions={<LevelBadge result={compliance} />}
      />

      {compliance.issues.length > 0 ? (
        <Card className="mb-6">
          <h2 className="font-medium">What needs doing</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {compliance.issues.map((issue) => (
              <li key={issue.message} className="flex items-center gap-2">
                <Badge tone={issue.severity === "high" ? "red" : "amber"}>{issue.severity === "high" ? "Urgent" : "Soon"}</Badge>
                {issue.message}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* 1. Registration readiness wizard */}
      <section id="registration" className="mb-10 scroll-mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Registration</h2>
          <RegistrationBadge status={compliance.registration} />
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <Card>
            <h3 className="mb-4 font-medium">Property details</h3>
            <ActionForm action={updateProperty} submitLabel="Save details">
              <input type="hidden" name="id" value={property.id} />
              <PropertyFields property={property} />
            </ActionForm>
          </Card>
          <div className="space-y-6">
            <Card>
              <h3 className="font-medium">Deadline</h3>
              {region ? (
                <p className="mt-1 text-sm text-zinc-700">
                  {region.name}: registration opens {formatUkDate(region.opens_on)}, deadline{" "}
                  <strong>{formatUkDate(region.deadline)}</strong>.
                  {window?.phase === "overdue" ? ` Passed ${window.daysOverdue} days ago.` : null}
                  {window && window.phase !== "overdue" ? ` ${window.daysUntilDeadline} days left.` : null}
                </p>
              ) : (
                <p className="mt-1 text-sm text-zinc-700">
                  No English region found for this postcode. The register covers England only.
                </p>
              )}
            </Card>
            <Card>
              <h3 className="font-medium">Checklist for GOV.UK</h3>
              <ul className="mt-3 space-y-1.5 text-sm">
                {checklist.map((item) => (
                  <li key={item.key} className="flex items-start gap-2">
                    <span aria-hidden className={item.done ? "text-emerald-700" : "text-zinc-400"}>
                      {item.done ? "✓" : "○"}
                    </span>
                    <span className={item.done ? "" : "text-zinc-700"}>
                      {item.label}
                      {!item.done && item.owner === "landlord" ? (
                        <Link href={`/landlords/${landlord.id}`} className="ml-1 text-emerald-800 underline">
                          add
                        </Link>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <ButtonLink href={`/properties/${property.id}/pack`} variant="secondary">
                  Open data pack
                </ButtonLink>
              </div>
            </Card>
            {property.registration_status === "registered" ? (
              <Card>
                <h3 className="font-medium">Registered</h3>
                <p className="mt-1 text-sm text-zinc-700">
                  Number {property.registration_number}, on {formatUkDate(property.registered_on)}.
                </p>
              </Card>
            ) : (
              <Card>
                <h3 className="font-medium">Done it on GOV.UK?</h3>
                <p className="mb-3 mt-1 text-sm text-zinc-600">The landlord submits on GOV.UK. Record the result here.</p>
                <ActionForm action={markRegistered} submitLabel="Mark as registered">
                  <input type="hidden" name="id" value={property.id} />
                  <Field label="Registration number" name="registration_number">
                    <Input name="registration_number" required />
                  </Field>
                  <Field label="Date registered" name="registered_on">
                    <Input name="registered_on" type="date" max={today} required />
                  </Field>
                </ActionForm>
              </Card>
            )}
          </div>
        </div>
      </section>

      {/* 2. Certificate vault */}
      <section id="certificates" className="mb-10 scroll-mt-6">
        <h2 className="mb-3 text-lg font-semibold">Certificates and checks</h2>
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <Card className="p-0">
            <table className="w-full text-left text-sm">
              <thead className="text-zinc-600">
                <tr>
                  <th className="px-5 py-3 font-medium">Requirement</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {requiredCertificates(property).map((type) => (
                  <tr key={`required-${type}`} className="border-t border-zinc-100 bg-zinc-50/60">
                    <td className="px-5 py-2">
                      <span className="font-medium">{CERTIFICATE_LABELS[type]}</span>
                      <span className="block text-xs text-zinc-500">{COMPLIANCE_ITEMS[type].help}</span>
                    </td>
                    <td className="px-5 py-2">
                      <CertBadge state={compliance.certificates[type]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {certificates.length > 0 ? (
              <table className="w-full border-t border-zinc-200 text-left text-sm">
                <thead className="text-zinc-600">
                  <tr>
                    <th className="px-5 py-3 font-medium">Records</th>
                    <th className="px-5 py-3 font-medium">Date</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {certificates.map((c) => {
                    const perTenancy = isPerTenancy(c.type);
                    const current = perTenancy && isForCurrentTenancy(c.issued_on, property.tenancy_start);
                    return (
                      <tr key={c.id} className="border-t border-zinc-100">
                        <td className="px-5 py-2">
                          {CERTIFICATE_LABELS[c.type]}
                          {c.file_name ? <span className="block text-xs text-zinc-500">{c.file_name}</span> : null}
                        </td>
                        <td className="px-5 py-2">
                          {perTenancy
                            ? `Done ${formatUkDate(c.issued_on)}`
                            : c.expires_on
                              ? `Expires ${formatUkDate(c.expires_on)}`
                              : formatUkDate(c.issued_on)}
                        </td>
                        <td className="px-5 py-2">
                          {c.status === "pending_review" ? (
                            <Badge tone="amber">Needs checking</Badge>
                          ) : perTenancy ? (
                            current ? (
                              <Badge tone="green">Current tenancy</Badge>
                            ) : (
                              <Badge>Earlier tenancy</Badge>
                            )
                          ) : c.type === "other" ? null : (
                            <CertBadge state={certificateState(c.expires_on, today)} />
                          )}
                        </td>
                        <td className="px-5 py-2 text-right">
                          {c.status === "pending_review" ? (
                            <Link className="text-emerald-800 underline" href={`/properties/${property.id}/certificates/${c.id}`}>
                              Check
                            </Link>
                          ) : c.file_path ? (
                            <a className="text-emerald-800 underline" href={`/api/files/certificates/${c.id}`} target="_blank" rel="noreferrer">
                              View
                            </a>
                          ) : isCheckType(c.type) ? (
                            // Checks have no review page, so this is the only way to correct one.
                            <form action={rejectCertificate}>
                              <input type="hidden" name="id" value={c.id} />
                              <input type="hidden" name="property_id" value={property.id} />
                              <button type="submit" className="text-red-700 underline">
                                Remove
                              </button>
                            </form>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
          </Card>
          <div className="space-y-6">
            <Card>
              <h3 className="font-medium">Upload a document</h3>
              <p className="mb-3 mt-1 text-sm text-zinc-600">
                A photo or PDF of a gas safety record, EICR, EPC, HMO licence, risk assessment or deposit protection
                certificate. We read the dates; you check them before they are saved.
              </p>
              <ActionForm action={uploadCertificate} submitLabel="Upload and read" pendingLabel="Reading the document…">
                <input type="hidden" name="property_id" value={property.id} />
                <Input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" required />
              </ActionForm>
            </Card>
            <Card>
              <h3 className="font-medium">Record a check</h3>
              <p className="mb-3 mt-1 text-sm text-zinc-600">
                For checks with no certificate. Only the date is kept: never upload a tenant&apos;s ID documents.
              </p>
              <ActionForm action={recordCheck} submitLabel="Save check">
                <input type="hidden" name="property_id" value={property.id} />
                <Field label="Check" name="type">
                  <Select name="type" required>
                    {CHECK_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {CERTIFICATE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Date done" name="done_on">
                  <Input name="done_on" type="date" required max={today} defaultValue={today} />
                </Field>
              </ActionForm>
            </Card>
          </div>
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          Requirements for England as understood in November 2026. Check GOV.UK for changes.
        </p>
      </section>

      {/* 3. Receipts and income */}
      <section id="money" className="scroll-mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Income and expenses</h2>
          <ButtonLink
            variant="secondary"
            href={`/api/export?quarter=${encodeURIComponent(quarter.label)}&property=${property.id}`}
          >
            Export {quarter.label} CSV
          </ButtonLink>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <Card className="p-0">
            <div className="flex gap-8 border-b border-zinc-100 px-5 py-4 text-sm">
              <div>
                <p className="text-zinc-600">{quarter.label} income</p>
                <p className="text-lg font-semibold">{formatPence(income)}</p>
              </div>
              <div>
                <p className="text-zinc-600">Expenses</p>
                <p className="text-lg font-semibold">{formatPence(expenses)}</p>
              </div>
              <div>
                <p className="text-zinc-600">Quarter</p>
                <p className="text-sm">
                  {formatUkDate(quarter.start)} to {formatUkDate(quarter.end)}
                </p>
              </div>
            </div>
            <table className="w-full text-left text-sm">
              <tbody>
                {transactions.slice(0, 25).map((t) => (
                  <tr key={t.id} className="border-t border-zinc-100 first:border-t-0">
                    <td className="px-5 py-2 text-zinc-600">{formatUkDate(t.occurred_on)}</td>
                    <td className="px-5 py-2">
                      {categoryLabel(t.kind, t.category)}
                      {t.description ? <span className="block text-xs text-zinc-500">{t.description}</span> : null}
                    </td>
                    <td className={`px-5 py-2 text-right tabular-nums ${t.kind === "income" ? "text-emerald-800" : ""}`}>
                      {t.kind === "expense" ? "−" : ""}
                      {formatPence(t.amount_pence)}
                    </td>
                    <td className="px-5 py-2 text-right">
                      <form action={deleteTransaction}>
                        <input type="hidden" name="id" value={t.id} />
                        <input type="hidden" name="property_id" value={property.id} />
                        <button className="text-xs text-zinc-500 hover:text-red-700" type="submit">
                          Remove
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
                {transactions.length === 0 ? (
                  <tr>
                    <td className="px-5 py-6 text-center text-zinc-500">Nothing recorded yet.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </Card>
          <div className="space-y-6">
            <Card>
              <h3 className="font-medium">Snap a receipt</h3>
              <p className="mb-3 mt-1 text-sm text-zinc-600">We suggest the amount and HMRC category. You confirm.</p>
              <ActionForm action={uploadReceipt} submitLabel="Upload receipt" pendingLabel="Reading the receipt…">
                <input type="hidden" name="property_id" value={property.id} />
                <Input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" required />
              </ActionForm>
            </Card>
            <Card>
              <h3 className="font-medium">No receipt?</h3>
              <ButtonLink href={`/properties/${property.id}/transactions/new`} variant="secondary" className="mt-3">
                Add rent or an expense by hand
              </ButtonLink>
            </Card>
          </div>
        </div>
      </section>
    </>
  );
}
