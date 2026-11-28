import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { ReceiptExtraction } from "@/lib/ai/extract";
import { requireWorkspace } from "@/lib/data";
import { todayInLondon } from "@/lib/domain/dates";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/domain/tax";
import { createTransaction } from "../../../../actions/documents";

export const metadata: Metadata = { title: "Add income or expense" };

export default async function NewTransactionPage({ params, searchParams }: PageProps<"/properties/[id]/transactions/new">) {
  const [{ id }, query] = await Promise.all([params, searchParams, requireWorkspace()]);
  const receipt = typeof query.receipt === "string" && query.receipt.startsWith(`${id}/`) ? query.receipt : null;

  // The suggestion travels in the URL, so validate it like any other user input.
  let suggestion: ReceiptExtraction | null = null;
  if (typeof query.suggestion === "string") {
    try {
      const parsed = ReceiptExtraction.safeParse(JSON.parse(query.suggestion));
      suggestion = parsed.success ? parsed.data : null;
    } catch {
      suggestion = null;
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title={suggestion ? "Check the receipt" : "Add income or an expense"}
        description={suggestion ? "We suggested these from the receipt. Change anything that is wrong." : undefined}
        actions={suggestion ? <Badge tone={suggestion.confidence === "high" ? "green" : "amber"}>Confidence: {suggestion.confidence}</Badge> : null}
      />
      <Card>
        {receipt ? (
          <p className="mb-4 text-sm text-zinc-600">
            Receipt attached{suggestion?.supplier ? ` from ${suggestion.supplier}` : ""}.
          </p>
        ) : null}
        <ActionForm action={createTransaction} submitLabel="Save">
          <input type="hidden" name="property_id" value={id} />
          {receipt ? <input type="hidden" name="receipt_path" value={receipt} /> : null}
          {suggestion ? <input type="hidden" name="ai_json" value={JSON.stringify(suggestion)} /> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" name="kind">
              <Select name="kind" defaultValue={suggestion?.kind ?? "expense"}>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </Select>
            </Field>
            <Field label="Date" name="occurred_on">
              <Input name="occurred_on" type="date" required defaultValue={suggestion?.occurred_on ?? todayInLondon()} />
            </Field>
            <Field label="Amount (£)" name="amount">
              <Input name="amount" inputMode="decimal" required defaultValue={suggestion?.amount ?? ""} placeholder="120.50" />
            </Field>
            <Field label="HMRC category" name="category" help="Must match the type.">
              <Select name="category" defaultValue={suggestion?.category ?? "repairsAndMaintenance"}>
                <optgroup label="Income">
                  {Object.entries(INCOME_CATEGORIES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Expenses">
                  {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </optgroup>
              </Select>
            </Field>
          </div>
          <Field label="Description" name="description">
            <Input name="description" maxLength={200} defaultValue={suggestion?.description ?? ""} />
          </Field>
        </ActionForm>
      </Card>
    </div>
  );
}
