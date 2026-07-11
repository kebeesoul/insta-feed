import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { NextRequest, NextResponse } from "next/server";
import { newId } from "@/lib/id";
import { finalizeAsset } from "@/lib/server/assets";
import { ensureStorageDirs, maxMediaBytes, sanitizeExt, tmpDir } from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Streaming file upload — the client sends the raw file as the request body
 * (fetch(file)), so nothing is buffered in memory regardless of file size.
 * POST /api/upload?filename=<name>
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const fileName = request.nextUrl.searchParams.get("filename") ?? "upload.bin";
  const ext = sanitizeExt(path.extname(fileName).slice(1));
  if (ext === "bin") {
    return NextResponse.json(
      { error: "지원하지 않는 파일 형식입니다 (영상: mp4/mov/webm…, 이미지: jpg/png/webp…)" },
      { status: 415 },
    );
  }
  if (!request.body) {
    return NextResponse.json({ error: "empty request body" }, { status: 400 });
  }

  ensureStorageDirs();
  const cap = maxMediaBytes();
  const tmpPath = path.join(tmpDir(), `${newId("up")}.${ext}`);
  let total = 0;

  try {
    const counter = async function* (source: AsyncIterable<Uint8Array>) {
      for await (const chunk of source) {
        total += chunk.byteLength;
        if (total > cap) {
          throw new Error(`파일이 크기 제한(${Math.round(cap / 1024 / 1024)}MB)을 초과했습니다`);
        }
        yield chunk;
      }
    };
    const nodeStream = Readable.fromWeb(request.body as import("stream/web").ReadableStream<Uint8Array>);
    await pipeline(nodeStream, counter, fs.createWriteStream(tmpPath));

    const asset = await finalizeAsset({ tmpPath, fileName, ext, sizeBytes: total });
    return NextResponse.json(asset, { status: 201 });
  } catch (err) {
    await fsp.rm(tmpPath, { force: true });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "upload failed" },
      { status: 400 },
    );
  }
}
