import { NextRequest, NextResponse } from "next/server";
import { renderRequestSchema } from "@/lib/schemas";
import { createRenderJob } from "@/lib/server/jobs";
import { loadAsset } from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/render → RenderJob (queued). Video backgrounds only. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const parsed = renderRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `invalid render request: ${issue ? `${issue.path.join(".")} ${issue.message}` : "unknown"}` },
      { status: 400 },
    );
  }

  const asset = await loadAsset(parsed.data.assetId);
  if (!asset) {
    return NextResponse.json({ error: "asset not found — 배경 미디어를 다시 업로드하세요" }, { status: 404 });
  }
  if (asset.kind !== "video") {
    return NextResponse.json(
      { error: "이미지 배경은 브라우저에서 PNG/JPG로 저장됩니다 — MP4 렌더는 영상 배경 전용입니다" },
      { status: 400 },
    );
  }

  const job = await createRenderJob(parsed.data, asset);
  return NextResponse.json(job, { status: 202 });
}
