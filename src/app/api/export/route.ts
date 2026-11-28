import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { quarterCsv, type ExportTransaction } from "@/lib/domain/csv";
import { parseQuarterLabel } from "@/lib/domain/tax";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * CSV of one tax quarter for an accountant or HMRC-recognised software.
 * Optional filters: property=<id> or landlord=<id>. Row-level security
 * limits the rows to what the user may see.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const quarter = parseQuarterLabel(params.get("quarter") ?? "");
  if (!quarter) return NextResponse.json({ error: "quarter must look like 2027-28 Q1" }, { status: 400 });
  const property = z.uuid().optional().safeParse(params.get("property") ?? undefined);
  const landlord = z.uuid().optional().safeParse(params.get("landlord") ?? undefined);
  if (!property.success || !landlord.success) return NextResponse.json({ error: "bad filter" }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "sign in" }, { status: 401 });

  let query = supabase
    .from("transactions")
    .select("occurred_on, kind, category, description, amount_pence, tax_quarter, property:properties!inner(id, address_line1, postcode, landlord_id)")
    .eq("tax_quarter", quarter.label);
  if (property.data) query = query.eq("property_id", property.data);
  if (landlord.data) query = query.eq("property.landlord_id", landlord.data);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "export failed" }, { status: 500 });

  type Row = Omit<ExportTransaction, "property"> & { property: { address_line1: string; postcode: string } };
  const csv = quarterCsv(
    (data as unknown as Row[]).map((r) => ({ ...r, property: `${r.property.address_line1}, ${r.property.postcode}` })),
  );
  const filename = `transactions-${quarter.label.replace(/\s/g, "-")}.csv`;
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}
