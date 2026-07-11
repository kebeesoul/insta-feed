import { NextResponse } from "next/server";
import { listAssets } from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/media → MediaAsset[] (recent first) — the media library. */
export async function GET(): Promise<NextResponse> {
  const assets = await listAssets();
  return NextResponse.json(assets);
}
