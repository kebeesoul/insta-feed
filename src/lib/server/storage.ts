import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { mediaAssetSchema, type MediaAsset } from "@/lib/schemas";
import { isSafeId } from "@/lib/id";

/**
 * Local storage layout (all under STORAGE_ROOT, default <repo>/workspace):
 *   uploads/{assetId}.{ext}    media bytes
 *   uploads/{assetId}.json     MediaAsset metadata
 *   renders/{jobId}/overlay.png / out.mp4 / job.json
 *   tmp/                       in-flight downloads
 * Paths are env-injected — never hardcoded (repo is public).
 */

export function storageRoot(): string {
  return process.env.STORAGE_ROOT || path.join(process.cwd(), "workspace");
}

export function uploadsDir(): string {
  return path.join(storageRoot(), "uploads");
}

export function rendersDir(): string {
  return path.join(storageRoot(), "renders");
}

export function tmpDir(): string {
  return path.join(storageRoot(), "tmp");
}

export function ensureStorageDirs(): void {
  for (const dir of [uploadsDir(), rendersDir(), tmpDir()]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function maxMediaBytes(): number {
  const mb = Number(process.env.MAX_MEDIA_MB || 2048);
  return (Number.isFinite(mb) && mb > 0 ? mb : 2048) * 1024 * 1024;
}

const EXT_WHITELIST = new Set([
  "mp4", "mov", "m4v", "webm", "mkv", "avi", "gif",
  "jpg", "jpeg", "png", "webp", "bmp", "heic", "avif",
]);

export function sanitizeExt(ext: string): string {
  const clean = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
  return EXT_WHITELIST.has(clean) ? clean : "bin";
}

export function assetMediaPath(asset: Pick<MediaAsset, "id" | "ext">): string {
  if (!isSafeId(asset.id)) throw new Error("invalid asset id");
  return path.join(uploadsDir(), `${asset.id}.${sanitizeExt(asset.ext)}`);
}

function assetMetaPath(id: string): string {
  if (!isSafeId(id)) throw new Error("invalid asset id");
  return path.join(uploadsDir(), `${id}.json`);
}

export async function saveAssetMeta(asset: MediaAsset): Promise<void> {
  ensureStorageDirs();
  await fsp.writeFile(assetMetaPath(asset.id), JSON.stringify(asset, null, 2), "utf8");
}

export async function loadAsset(id: string): Promise<MediaAsset | null> {
  if (!isSafeId(id)) return null;
  try {
    const raw = await fsp.readFile(assetMetaPath(id), "utf8");
    return mediaAssetSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function listAssets(): Promise<MediaAsset[]> {
  ensureStorageDirs();
  const entries = await fsp.readdir(uploadsDir());
  const assets: MediaAsset[] = [];
  for (const entry of entries) {
    if (!entry.endsWith(".json")) continue;
    const asset = await loadAsset(entry.slice(0, -5));
    if (asset) assets.push(asset);
  }
  assets.sort((a, b) => b.createdAt - a.createdAt);
  return assets;
}

export async function deleteAsset(id: string): Promise<boolean> {
  const asset = await loadAsset(id);
  if (!asset) return false;
  await fsp.rm(assetMediaPath(asset), { force: true });
  await fsp.rm(assetMetaPath(id), { force: true });
  return true;
}

export const MIME_BY_EXT: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4v: "video/x-m4v",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  gif: "image/gif",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  bmp: "image/bmp",
  heic: "image/heic",
  avif: "image/avif",
  bin: "application/octet-stream",
};

export function extFromMime(mime: string): string | null {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  for (const [ext, m] of Object.entries(MIME_BY_EXT)) {
    if (m === base && ext !== "jpeg") return ext;
  }
  return null;
}
