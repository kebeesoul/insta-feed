import fsp from "node:fs/promises";
import { newId } from "@/lib/id";
import type { MediaAsset } from "@/lib/schemas";
import { probeMedia } from "@/lib/server/ffprobe";
import { assetMediaPath, ensureStorageDirs, sanitizeExt, saveAssetMeta } from "@/lib/server/storage";

/**
 * Promote a temp file into the asset store: probe it (rejects non-media),
 * move it under uploads/ and persist metadata. Shared by file upload and
 * URL import so both entry points produce identical MediaAsset records.
 */
export async function finalizeAsset(input: {
  tmpPath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
}): Promise<MediaAsset> {
  ensureStorageDirs();
  let probe;
  try {
    probe = await probeMedia(input.tmpPath);
  } catch (err) {
    await fsp.rm(input.tmpPath, { force: true });
    throw new Error(
      `미디어 파일을 해석할 수 없습니다 (${err instanceof Error ? err.message.slice(0, 200) : "probe failed"})`,
    );
  }

  const asset: MediaAsset = {
    id: newId("asset"),
    kind: probe.kind,
    fileName: input.fileName.slice(0, 200),
    ext: sanitizeExt(input.ext),
    width: probe.width,
    height: probe.height,
    duration: probe.duration,
    fps: probe.fps,
    bitrate: probe.bitrate,
    hasAudio: probe.hasAudio,
    audioCodec: probe.audioCodec,
    sizeBytes: input.sizeBytes,
    url: "",
    createdAt: Date.now(),
  };
  asset.url = `/api/media/${asset.id}`;

  const dest = assetMediaPath(asset);
  await fsp.rename(input.tmpPath, dest).catch(async () => {
    // cross-device fallback
    await fsp.copyFile(input.tmpPath, dest);
    await fsp.rm(input.tmpPath, { force: true });
  });
  await saveAssetMeta(asset);
  return asset;
}
