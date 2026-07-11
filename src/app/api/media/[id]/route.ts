import fs from "node:fs";
import fsp from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { assetMediaPath, deleteAsset, loadAsset, MIME_BY_EXT } from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/media/[id] — stream media bytes with Range support so <video>
 * elements can seek. DELETE removes the asset (bytes + metadata).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
): Promise<Response> {
  const asset = await loadAsset(params.id);
  if (!asset) return NextResponse.json({ error: "asset not found" }, { status: 404 });

  const filePath = assetMediaPath(asset);
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return NextResponse.json({ error: "media file missing" }, { status: 404 });
  }

  const mime = MIME_BY_EXT[asset.ext] ?? "application/octet-stream";
  const range = request.headers.get("range");

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        const stream = fs.createReadStream(filePath, { start, end });
        return new Response(streamToWeb(stream), {
          status: 206,
          headers: {
            "content-type": mime,
            "content-length": String(end - start + 1),
            "content-range": `bytes ${start}-${end}/${stat.size}`,
            "accept-ranges": "bytes",
            "cache-control": "private, max-age=31536000, immutable",
          },
        });
      }
    }
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${stat.size}` },
    });
  }

  const stream = fs.createReadStream(filePath);
  return new Response(streamToWeb(stream), {
    status: 200,
    headers: {
      "content-type": mime,
      "content-length": String(stat.size),
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  const ok = await deleteAsset(params.id);
  if (!ok) return NextResponse.json({ error: "asset not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

function streamToWeb(stream: fs.ReadStream): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on("data", (chunk) => controller.enqueue(new Uint8Array(chunk as Buffer)));
      stream.on("end", () => controller.close());
      stream.on("error", (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });
}
