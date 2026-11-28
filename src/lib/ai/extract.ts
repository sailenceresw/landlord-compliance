import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { isIsoDate } from "@/lib/domain/dates";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/domain/tax";
import { env } from "@/lib/env";

/**
 * Claude reads uploaded documents and suggests field values. The output is
 * only ever a suggestion: it is stored in ai_json and shown pre-filled in a
 * form that a person must confirm. Nothing here writes to the database.
 */

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

export function canExtract(mimeType: string): boolean {
  return mimeType === "application/pdf" || (IMAGE_TYPES as readonly string[]).includes(mimeType);
}

function documentBlock(bytes: ArrayBuffer, mimeType: string): Anthropic.ContentBlockParam {
  const data = Buffer.from(bytes).toString("base64");
  if (mimeType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  }
  return { type: "image", source: { type: "base64", media_type: mimeType as ImageType, data } };
}

let client: Anthropic | null = null;
function anthropic() {
  client ??= new Anthropic({ apiKey: env.anthropicKey() });
  return client;
}

const isoOrNull = (d: string | null) => (d && isIsoDate(d) ? d : null);

// ---------------------------------------------------------------------------
// Certificates
// ---------------------------------------------------------------------------

export const CertificateExtraction = z.object({
  type: z.enum(["gas_safety", "eicr", "epc", "other"]),
  property_address: z.string().nullable(),
  postcode: z.string().nullable(),
  issued_on: z.string().nullable().describe("Date of inspection or issue, YYYY-MM-DD"),
  expires_on: z.string().nullable().describe("Expiry or next inspection due date if printed, YYYY-MM-DD"),
  certificate_number: z.string().nullable(),
  epc_rating: z.enum(["A", "B", "C", "D", "E", "F", "G"]).nullable(),
  eicr_outcome: z.enum(["satisfactory", "unsatisfactory"]).nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  notes: z.string().nullable().describe("Anything the person checking should look at, in one sentence"),
});
export type CertificateExtraction = z.infer<typeof CertificateExtraction>;

const CERTIFICATE_PROMPT = `You are reading a UK residential property safety document for a landlord.
Identify which document it is:
- gas_safety: Landlord Gas Safety Record / CP12
- eicr: Electrical Installation Condition Report
- epc: Energy Performance Certificate
- other: anything else
Extract the fields exactly as printed. Dates must be YYYY-MM-DD; UK documents write dates day first.
If a field is not on the document, return null. Never guess an expiry date that is not printed.
Set confidence to low if the image is blurred, cropped or the document type is unclear.`;

export async function extractCertificate(bytes: ArrayBuffer, mimeType: string): Promise<CertificateExtraction> {
  const message = await anthropic().messages.parse({
    model: env.anthropicModel(),
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: [documentBlock(bytes, mimeType), { type: "text", text: CERTIFICATE_PROMPT }],
      },
    ],
    output_config: { format: zodOutputFormat(CertificateExtraction) },
  });
  const out = message.parsed_output;
  if (!out) throw new Error("The document could not be read");
  // Structured output guarantees shape, not calendar validity.
  return { ...out, issued_on: isoOrNull(out.issued_on), expires_on: isoOrNull(out.expires_on) };
}

// ---------------------------------------------------------------------------
// Receipts and income
// ---------------------------------------------------------------------------

const categoryKeys = [...Object.keys(INCOME_CATEGORIES), ...Object.keys(EXPENSE_CATEGORIES)] as [string, ...string[]];

export const ReceiptExtraction = z.object({
  kind: z.enum(["income", "expense"]),
  category: z.enum(categoryKeys),
  occurred_on: z.string().nullable().describe("YYYY-MM-DD"),
  amount: z.string().nullable().describe("Total in pounds, e.g. 120.50"),
  supplier: z.string().nullable(),
  description: z.string().describe("Short description, under 80 characters"),
  confidence: z.enum(["high", "medium", "low"]),
});
export type ReceiptExtraction = z.infer<typeof ReceiptExtraction>;

const RECEIPT_PROMPT = `You are reading a receipt, invoice or rent statement for a UK residential landlord.
Pick the HMRC UK property category that fits best:
Income: ${Object.entries(INCOME_CATEGORIES).map(([k, v]) => `${k} (${v})`).join("; ")}.
Expenses: ${Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => `${k} (${v})`).join("; ")}.
Mortgage interest on a residential let is residentialFinancialCost, not financialCosts.
Use the total including VAT. Dates must be YYYY-MM-DD; UK documents write dates day first.
If a field is not visible, return null.`;

export async function extractReceipt(bytes: ArrayBuffer, mimeType: string): Promise<ReceiptExtraction> {
  const message = await anthropic().messages.parse({
    model: env.anthropicModel(),
    max_tokens: 512,
    messages: [{ role: "user", content: [documentBlock(bytes, mimeType), { type: "text", text: RECEIPT_PROMPT }] }],
    output_config: { format: zodOutputFormat(ReceiptExtraction) },
  });
  const out = message.parsed_output;
  if (!out) throw new Error("The receipt could not be read");
  return { ...out, occurred_on: isoOrNull(out.occurred_on) };
}
