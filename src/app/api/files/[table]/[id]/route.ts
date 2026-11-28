import { NextResponse } from "next/server";
import { z } from "zod";
import { logEvent } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const Params = z.object({ table: z.enum(["certificates", "transactions"]), id: z.uuid() });

/**
 * Opens a stored document. The record is fetched as the user, so row-level
 * security decides access; the file is then served through a signed URL that
 * lasts one minute, and the view is written to the audit log.
 */
export async function GET(_: Request, { params }: RouteContext<"/api/files/[table]/[id]">) {
  const parsed = Params.safeParse(await params);
  if (!parsed.success) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { table, id } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const column = table === "certificates" ? "file_path" : "receipt_path";
  const { data } = await supabase.from(table).select(column).eq("id", id).maybeSingle<Record<string, string | null>>();
  const path = data?.[column];
  if (!path) return NextResponse.json({ error: "not found" }, { status: 404 });

  const { data: signed, error } = await supabase.storage.from("documents").createSignedUrl(path, 60);
  if (error || !signed) return NextResponse.json({ error: "not available" }, { status: 404 });

  await logEvent("document.viewed", table, id);
  return NextResponse.redirect(signed.signedUrl, { headers: { "cache-control": "private, no-store" } });
}
