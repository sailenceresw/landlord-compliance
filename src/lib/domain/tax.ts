import { addDays, isIsoDate, type IsoDate } from "./dates";

/**
 * Making Tax Digital for Income Tax uses the tax year (6 April to 5 April)
 * split into four standard quarterly periods:
 *   Q1 6 Apr – 5 Jul, Q2 6 Jul – 5 Oct, Q3 6 Oct – 5 Jan, Q4 6 Jan – 5 Apr.
 * Labels look like "2027-28 Q1".
 */
export type TaxQuarter = { label: string; start: IsoDate; end: IsoDate };

export function taxYearStart(date: IsoDate): number {
  if (!isIsoDate(date)) throw new RangeError(`Not an ISO date: ${date}`);
  const [y, m, d] = date.split("-").map(Number);
  return m > 4 || (m === 4 && d >= 6) ? y : y - 1;
}

function label(startYear: number, q: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")} Q${q}`;
}

export function quarterBounds(startYear: number, q: 1 | 2 | 3 | 4): TaxQuarter {
  const starts = [`${startYear}-04-06`, `${startYear}-07-06`, `${startYear}-10-06`, `${startYear + 1}-01-06`];
  const start = starts[q - 1];
  const end = q === 4 ? `${startYear + 1}-04-05` : addDays(starts[q], -1);
  return { label: label(startYear, q), start, end };
}

export function taxQuarterFor(date: IsoDate): TaxQuarter {
  const year = taxYearStart(date);
  for (const q of [1, 2, 3, 4] as const) {
    const bounds = quarterBounds(year, q);
    if (date >= bounds.start && date <= bounds.end) return bounds;
  }
  /* c8 ignore next */
  throw new Error("unreachable");
}

export function parseQuarterLabel(value: string): TaxQuarter | null {
  const m = /^(\d{4})-(\d{2}) Q([1-4])$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  if ((year + 1) % 100 !== Number(m[2])) return null;
  return quarterBounds(year, Number(m[3]) as 1 | 2 | 3 | 4);
}

/**
 * HMRC property income and expense categories (UK property business,
 * non-FHL). Keys follow the HMRC MTD property API field names so the CSV can
 * map straight onto them later.
 */
export const INCOME_CATEGORIES = {
  periodAmount: "Rent received",
  premiumsOfLeaseGrant: "Lease premiums",
  reversePremiums: "Reverse premiums",
  otherIncome: "Other property income",
} as const;

export const EXPENSE_CATEGORIES = {
  premisesRunningCosts: "Rent, rates, insurance, ground rent",
  repairsAndMaintenance: "Repairs and maintenance",
  financialCosts: "Loan interest and finance costs (non-residential)",
  professionalFees: "Legal, management and professional fees",
  costOfServices: "Services provided (cleaning, utilities)",
  travelCosts: "Travel",
  residentialFinancialCost: "Residential mortgage interest",
  other: "Other allowable expenses",
} as const;

export type IncomeCategory = keyof typeof INCOME_CATEGORIES;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;

export function isCategory(kind: "income" | "expense", value: string): boolean {
  return kind === "income" ? value in INCOME_CATEGORIES : value in EXPENSE_CATEGORIES;
}

export function categoryLabel(kind: "income" | "expense", value: string): string {
  const table: Record<string, string> = kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return table[value] ?? value;
}

/** Parses "12.50", "£1,200", "1200" into pence. Returns null for anything else. */
export function parseAmountToPence(input: string): number | null {
  const cleaned = input.replace(/[£,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [pounds, pence = ""] = cleaned.split(".");
  const value = Number(pounds) * 100 + Number(pence.padEnd(2, "0"));
  return value > 0 && Number.isSafeInteger(value) ? value : null;
}

export function formatPence(pence: number): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100);
}
