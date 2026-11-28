import { NextResponse } from "next/server";
import { z } from "zod";
import { logEvent } from "@/lib/data";
import { buildDataPack } from "@/lib/pack";

export async function GET(_: Request, { params }: RouteContext<"/api/pack/[id]">) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "not found" }, { status: 404 });
  const pack = await buildDataPack(id.data);
  await logEvent("datapack.downloaded", "properties", id.data);
  return new NextResponse(JSON.stringify(pack, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="registration-pack-${id.data}.json"`,
      "cache-control": "private, no-store",
    },
  });
}
