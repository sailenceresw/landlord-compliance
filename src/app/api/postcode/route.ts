import { NextResponse, type NextRequest } from "next/server";
import { todayInLondon } from "@/lib/domain/dates";
import { lookupPostcode, registrationWindow } from "@/lib/domain/regions";

/** Public: postcode to region, opening date and deadline. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const result = await lookupPostcode(q);
  if (!result.ok) {
    const status = result.reason === "unavailable" ? 503 : result.reason === "invalid" ? 400 : 404;
    return NextResponse.json(result, { status });
  }
  const window = result.region ? registrationWindow(result.region, todayInLondon()) : null;
  return NextResponse.json({ ...result, window }, { headers: { "cache-control": "public, max-age=86400" } });
}
