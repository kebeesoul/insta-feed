import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fetch as undiciFetch, EnvHttpProxyAgent, type Dispatcher } from "undici";
import { extFromMime, maxMediaBytes, sanitizeExt, tmpDir, ensureStorageDirs } from "@/lib/server/storage";
import { newId } from "@/lib/id";

const execFileAsync = promisify(execFile);

/**
 * URL import. Two strategies:
 *  1. Direct media URL (….mp4, ….jpg, CDN links …) → streamed download.
 *  2. Page URL (YouTube …) → optional yt-dlp fallback when the binary is
 *     available (YTDLP_PATH env or on PATH). Without yt-dlp, page URLs are
 *     rejected with a clear message.
 */

let proxyAgent: Dispatcher | undefined;
function dispatcher(): Dispatcher | undefined {
  if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy) {
    proxyAgent ??= new EnvHttpProxyAgent();
    return proxyAgent;
  }
  return undefined;
}

export interface DownloadedFile {
  filePath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
}

function extFromUrl(url: string): string | null {
  try {
    const pathname = new URL(url).pathname;
    const m = /\.([a-z0-9]{2,5})$/i.exec(pathname);
    if (!m || !m[1]) return null;
    const ext = sanitizeExt(m[1]);
    return ext === "bin" ? null : ext;
  } catch {
    return null;
  }
}

class DownloadError extends Error {}

async function streamToFile(body: ReadableStream<Uint8Array>, filePath: string, cap: number): Promise<number> {
  let total = 0;
  const counter = async function* (source: AsyncIterable<Uint8Array>) {
    for await (const chunk of source) {
      total += chunk.byteLength;
      if (total > cap) {
        throw new DownloadError(`file exceeds size limit (${Math.round(cap / 1024 / 1024)}MB)`);
      }
      yield chunk;
    }
  };
  const nodeStream = Readable.fromWeb(body as import("stream/web").ReadableStream<Uint8Array>);
  await pipeline(nodeStream, counter, fs.createWriteStream(filePath));
  return total;
}

async function ytdlpBinary(): Promise<string | null> {
  const configured = process.env.YTDLP_PATH;
  if (configured) return fs.existsSync(configured) ? configured : null;
  try {
    await execFileAsync("yt-dlp", ["--version"], { timeout: 10_000 });
    return "yt-dlp";
  } catch {
    return null;
  }
}

async function downloadWithYtdlp(url: string): Promise<DownloadedFile> {
  const bin = await ytdlpBinary();
  if (!bin) {
    throw new DownloadError(
      "이 링크는 직접 미디어 파일이 아닙니다. 파일 URL(.mp4/.jpg 등)을 사용하거나, 페이지 링크 임포트를 위해 yt-dlp를 설치하세요.",
    );
  }
  ensureStorageDirs();
  const outBase = path.join(tmpDir(), newId("dl"));
  await execFileAsync(
    bin,
    [
      "--no-playlist",
      "-f", "bv*[height<=2160]+ba/b",
      "--merge-output-format", "mp4",
      "-o", `${outBase}.%(ext)s`,
      url,
    ],
    { timeout: 10 * 60_000, maxBuffer: 16 * 1024 * 1024 },
  );
  const produced = (await fsp.readdir(tmpDir())).find((f) => f.startsWith(path.basename(outBase)));
  if (!produced) throw new DownloadError("yt-dlp did not produce an output file");
  const filePath = path.join(tmpDir(), produced);
  const stat = await fsp.stat(filePath);
  if (stat.size > maxMediaBytes()) {
    await fsp.rm(filePath, { force: true });
    throw new DownloadError("downloaded file exceeds size limit");
  }
  const ext = sanitizeExt(path.extname(produced).slice(1) || "mp4");
  return { filePath, fileName: produced, ext, sizeBytes: stat.size };
}

/** Download a URL into tmp storage, returning the temp file info. */
export async function downloadUrl(url: string): Promise<DownloadedFile> {
  ensureStorageDirs();
  const cap = maxMediaBytes();

  let res: Awaited<ReturnType<typeof undiciFetch>>;
  try {
    res = await undiciFetch(url, {
      dispatcher: dispatcher(),
      redirect: "follow",
      signal: AbortSignal.timeout(5 * 60_000),
      headers: { "user-agent": "Mozilla/5.0 (insta-feed importer)" },
    });
  } catch (err) {
    throw new DownloadError(`다운로드 실패: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!res.ok) {
    throw new DownloadError(`다운로드 실패: HTTP ${res.status}`);
  }

  const contentType = res.headers.get("content-type") ?? "";
  const isHtml = contentType.includes("text/html") || contentType.includes("application/xhtml");
  if (isHtml) {
    // Page URL (YouTube, blogs …) → drain and delegate to yt-dlp if present.
    try {
      await res.body?.cancel();
    } catch {
      /* ignore */
    }
    return downloadWithYtdlp(url);
  }

  const declaredSize = Number(res.headers.get("content-length") ?? 0);
  if (declaredSize > cap) {
    throw new DownloadError(`file exceeds size limit (${Math.round(cap / 1024 / 1024)}MB)`);
  }

  const ext = extFromMime(contentType) ?? extFromUrl(url) ?? "bin";
  if (ext === "bin") {
    throw new DownloadError(`지원하지 않는 콘텐츠 형식입니다: ${contentType || "unknown"}`);
  }
  if (!res.body) throw new DownloadError("empty response body");

  const fileName = decodeURIComponent(path.basename(new URL(url).pathname)) || `import.${ext}`;
  const filePath = path.join(tmpDir(), `${newId("dl")}.${ext}`);
  try {
    const sizeBytes = await streamToFile(res.body as ReadableStream<Uint8Array>, filePath, cap);
    return { filePath, fileName, ext, sizeBytes };
  } catch (err) {
    await fsp.rm(filePath, { force: true });
    if (err instanceof DownloadError) throw err;
    throw new DownloadError(`다운로드 실패: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export { DownloadError };
