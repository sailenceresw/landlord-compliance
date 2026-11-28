import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Badge, Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { requireWorkspace, type CertificateRow } from "@/lib/data";
import type { CertificateExtraction } from "@/lib/ai/extract";
import { CERTIFICATE_LABELS, type CertificateType } from "@/lib/domain/certificates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { confirmCertificate, rejectCertificate } from "../../../../actions/documents";

export const metadata: Metadata = { title: "Check certificate" };

/**
 * The human check. The model's reading is shown pre-filled; nothing counts
 * towards compliance until a person presses Confirm.
 */
export default async function ReviewCertificatePage({ params }: PageProps<"/properties/[id]/certificates/[certId]">) {
  const { id, certId } = await params;
  await requireWorkspace();
  const supabase = await createSupabaseServerClient();
  const { data: cert } = await supabase
    .from("certificates")
    .select("*")
    .eq("id", certId)
    .eq("property_id", id)
    .maybeSingle<CertificateRow>();
  if (!cert) notFound();

  const ai = (cert.ai_json ?? null) as CertificateExtraction | null;
  const isPdf = cert.file_name?.toLowerCase().endsWith(".pdf");
  const fileUrl = `/api/files/certificates/${cert.id}`;

  return (
    <>
      <PageHeader
        title="Check the details"
        description={ai ? "We read these from the document. Correct anything that is wrong." : "We could not read this document. Enter the details."}
        actions={ai ? <Badge tone={ai.confidence === "high" ? "green" : "amber"}>Reading confidence: {ai.confidence}</Badge> : null}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="min-h-96 p-2">
          {isPdf ? (
            <iframe src={fileUrl} title="Uploaded certificate" className="h-[70vh] w-full rounded" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived private URL
            <img src={fileUrl} alt="Uploaded certificate" className="w-full rounded" />
          )}
        </Card>
        <Card>
          {ai?.notes ? <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">{ai.notes}</p> : null}
          {ai?.property_address ? (
            <p className="mb-4 text-sm text-zinc-600">
              Address on the document: <strong>{ai.property_address}</strong>. Check it matches this property.
            </p>
          ) : null}
          {ai?.eicr_outcome === "unsatisfactory" ? (
            <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">
              This EICR is marked unsatisfactory. Remedial work must be done within 28 days.
            </p>
          ) : null}
          <ActionForm action={confirmCertificate} submitLabel="Confirm and save">
            <input type="hidden" name="id" value={cert.id} />
            <input type="hidden" name="property_id" value={id} />
            <Field label="Document type" name="type">
              <Select name="type" defaultValue={ai?.type ?? cert.type}>
                {(Object.keys(CERTIFICATE_LABELS) as CertificateType[]).map((t) => (
                  <option key={t} value={t}>
                    {CERTIFICATE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Issued or inspected on" name="issued_on">
                <Input name="issued_on" type="date" defaultValue={ai?.issued_on ?? cert.issued_on ?? ""} />
              </Field>
              <Field label="Expires on" name="expires_on" help="Leave blank to work it out from the issue date.">
                <Input name="expires_on" type="date" defaultValue={ai?.expires_on ?? cert.expires_on ?? ""} />
              </Field>
              <Field label="Certificate number" name="certificate_number">
                <Input name="certificate_number" defaultValue={ai?.certificate_number ?? ""} />
              </Field>
              <Field label="EPC rating" name="epc_rating" help="EPCs only, A to G.">
                <Input name="epc_rating" maxLength={1} defaultValue={ai?.epc_rating ?? ""} />
              </Field>
            </div>
          </ActionForm>
          <form action={rejectCertificate} className="mt-4 border-t border-zinc-100 pt-4">
            <input type="hidden" name="id" value={cert.id} />
            <input type="hidden" name="property_id" value={id} />
            <Button type="submit" variant="danger">
              Wrong file, delete it
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
