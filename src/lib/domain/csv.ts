import { categoryLabel } from "./tax";

/** RFC 4180 field quoting, plus a guard against spreadsheet formula injection. */
export function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  // A cell starting with = + - @ is run as a formula by Excel and Sheets.
  if (/^[=+\-@\t\r]/.test(s) && typeof value !== "number") s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}

export type ExportTransaction = {
  occurred_on: string;
  kind: "income" | "expense";
  category: string;
  description: string | null;
  amount_pence: number;
  property: string;
  tax_quarter: string;
};

/**
 * One row per transaction, followed by category totals, in a layout an
 * accountant or bridging software can import.
 */
export function quarterCsv(transactions: ExportTransaction[]): string {
  const header = ["Date", "Tax quarter", "Property", "Type", "HMRC category", "Category", "Description", "Amount (GBP)"];
  const sorted = [...transactions].sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
  const rows: (string | number | null)[][] = sorted.map((t) => [
    t.occurred_on,
    t.tax_quarter,
    t.property,
    t.kind,
    t.category,
    categoryLabel(t.kind, t.category),
    t.description,
    (t.amount_pence / 100).toFixed(2),
  ]);

  const totals = new Map<string, number>();
  for (const t of sorted) {
    const key = `${t.kind}:${t.category}`;
    totals.set(key, (totals.get(key) ?? 0) + t.amount_pence);
  }

  const summary: (string | number | null)[][] = [[], ["Totals"], ["Type", "HMRC category", "Category", "Amount (GBP)"]];
  for (const [key, pence] of [...totals.entries()].sort()) {
    const [kind, category] = key.split(":") as ["income" | "expense", string];
    summary.push([kind, category, categoryLabel(kind, category), (pence / 100).toFixed(2)]);
  }

  return toCsv([header, ...rows, ...summary]);
}
