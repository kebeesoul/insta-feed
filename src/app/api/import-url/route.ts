import { NextRequest, NextResponse } from "next/server";
import { importUrlRequestSchema } from "@/lib/schemas";
import { finalizeAsset } from "@/lib/server/assets";
import { downloadUrl, DownloadError } from "@/lib/server/download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

/** POST /api/import-url  { url } → MediaAsset */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const parsed = importUrlRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "올바른 URL을 입력하세요" }, { status: 400 });
  }
  const url = parsed.data.url;
  if (!/^https?:\/\//i.test(url)) {
    return NextResponse.json({ error: "http(s) URL만 지원합니다" }, { status: 400 });
  }

  try {
    const downloaded = await downloadUrl(url);
    const asset = await finalizeAsset({
      tmpPath: downloaded.filePath,
      fileName: downloaded.fileName,
      ext: downloaded.ext,
      sizeBytes: downloaded.sizeBytes,
    });
    return NextResponse.json(asset, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "import failed";
    const status = err instanceof DownloadError ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
