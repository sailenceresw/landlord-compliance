import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { getVercelOidcToken } from "@vercel/oidc";
import { z } from "zod";
import { DOCUMENT_TYPES, type CertificateType } from "@/lib/domain/certificates";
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

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh";

/**
 * Sent with every gateway request. The privacy notice names Anthropic as the
 * processor that reads documents, so the gateway must not fail over to other
 * hosts of the same model (Bedrock, Vertex). The cost: if Anthropic is down,
 * reading fails and people type the details in, rather than failing over.
 */
const GATEWAY_OPTIONS = { providerOptions: { gateway: { only: ["anthropic"] } } };

type Reader = { client: Anthropic; model: string; extra: Record<string, unknown> };

let direct: Anthropic | null = null;
let gatewayWithKey: Anthropic | null = null;
let warnedOff = false;

/**
 * Picks how to reach Claude, or returns null when AI reading is not set up
 * (the person then types the details in):
 * 1. ANTHROPIC_API_KEY: call Anthropic directly.
 * 2. AI_GATEWAY_API_KEY: Vercel AI Gateway with that key.
 * 3. On Vercel: AI Gateway with the deployment's own OIDC token. It rotates,
 *    so it is read and the client built on every call. Off Vercel this path
 *    is skipped, so an expired local token never triggers a CLI refresh in
 *    the middle of an upload.
 */
async function reader(): Promise<Reader | null> {
  const key = env.anthropicKeyIfSet();
  if (key) {
    direct ??= new Anthropic({ apiKey: key });
    return { client: direct, model: env.anthropicModel(), extra: {} };
  }

  const gatewayKey = env.aiGatewayKey();
  if (gatewayKey) {
    gatewayWithKey ??= new Anthropic({ apiKey: gatewayKey, baseURL: AI_GATEWAY_URL });
    return { client: gatewayWithKey, model: env.aiGatewayModel(), extra: GATEWAY_OPTIONS };
  }

  if (process.env.VERCEL) {
    try {
      const token = await getVercelOidcToken();
      return {
        client: new Anthropic({ apiKey: null, authToken: token, baseURL: AI_GATEWAY_URL }),
        model: env.aiGatewayModel(),
        extra: GATEWAY_OPTIONS,
      };
    } catch (err) {
      console.warn("AI reading is off: could not get the Vercel OIDC token for AI Gateway", err);
      return null;
    }
  }

  if (!warnedOff) {
    warnedOff = true;
    console.warn("AI reading is off: set ANTHROPIC_API_KEY or AI_GATEWAY_API_KEY to read uploads automatically");
  }
  return null;
}

const isoOrNull = (d: string | null) => (d && isIsoDate(d) ? d : null);

// ---------------------------------------------------------------------------
// Certificates
// ---------------------------------------------------------------------------

export const CertificateExtraction = z.object({
  // Every uploadable type from the rules table, so a new document item is
  // recognisable as soon as it is added there (the prompt below names them).
  type: z.enum(DOCUMENT_TYPES as [CertificateType, ...CertificateType[]]),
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
- hmo_licence: a council licence for a house in multiple occupation (HMO)
- fire_risk_assessment: a fire risk assessment report
- legionella_risk_assessment: a legionella or water hygiene risk assessment
- deposit_protection: a tenancy deposit protection certificate or prescribed information (DPS, TDS or mydeposits)
- other: anything else
For a deposit protection certificate, issued_on is the date the deposit was protected and expires_on is null.
For an HMO licence, expires_on is the licence end date. For risk assessments, expires_on is the review date if printed.
Extract the fields exactly as printed. Dates must be YYYY-MM-DD; UK documents write dates day first.
If a field is not on the document, return null. Never guess an expiry date that is not printed.
Set confidence to low if the image is blurred, cropped or the document type is unclear.`;

/** Returns null when AI reading is not set up. */
export async function extractCertificate(bytes: ArrayBuffer, mimeType: string): Promise<CertificateExtraction | null> {
  const ai = await reader();
  if (!ai) return null;
  const message = await ai.client.messages.parse({
    ...ai.extra,
    model: ai.model,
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

/** Returns null when AI reading is not set up. */
export async function extractReceipt(bytes: ArrayBuffer, mimeType: string): Promise<ReceiptExtraction | null> {
  const ai = await reader();
  if (!ai) return null;
  const message = await ai.client.messages.parse({
    ...ai.extra,
    model: ai.model,
    max_tokens: 512,
    messages: [{ role: "user", content: [documentBlock(bytes, mimeType), { type: "text", text: RECEIPT_PROMPT }] }],
    output_config: { format: zodOutputFormat(ReceiptExtraction) },
  });
  const out = message.parsed_output;
  if (!out) throw new Error("The receipt could not be read");
  return { ...out, occurred_on: isoOrNull(out.occurred_on) };
}
