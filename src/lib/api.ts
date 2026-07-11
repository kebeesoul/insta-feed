import {
  apiErrorSchema,
  mediaAssetSchema,
  renderJobSchema,
  type MediaAsset,
  type RenderJob,
  type RenderRequest,
} from "@/lib/schemas";
import { z } from "zod";

/**
 * Typed API client — every response is parsed with the same zod schemas the
 * server validates with, so a contract break fails loudly in development.
 */

async function parseError(res: Response): Promise<string> {
  try {
    const data = apiErrorSchema.safeParse(await res.json());
    if (data.success) return data.data.error;
  } catch {
    /* not json */
  }
  return `HTTP ${res.status}`;
}

/** Upload with progress via XHR (fetch cannot report upload progress). */
export function uploadFile(file: File, onProgress?: (p: number) => void): Promise<MediaAsset> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/upload?filename=${encodeURIComponent(file.name)}`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const parsed = mediaAssetSchema.safeParse(xhr.response);
        if (parsed.success) resolve(parsed.data);
        else reject(new Error("unexpected upload response"));
      } else {
        const err = apiErrorSchema.safeParse(xhr.response);
        reject(new Error(err.success ? err.data.error : `HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("네트워크 오류로 업로드에 실패했습니다"));
    xhr.send(file);
  });
}

export async function importUrl(url: string): Promise<MediaAsset> {
  const res = await fetch("/api/import-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return mediaAssetSchema.parse(await res.json());
}

export async function listMedia(): Promise<MediaAsset[]> {
  const res = await fetch("/api/media");
  if (!res.ok) throw new Error(await parseError(res));
  return z.array(mediaAssetSchema).parse(await res.json());
}

export async function deleteMedia(id: string): Promise<void> {
  const res = await fetch(`/api/media/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function startRender(req: RenderRequest): Promise<RenderJob> {
  const res = await fetch("/api/render", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return renderJobSchema.parse(await res.json());
}

export async function getRenderJob(jobId: string): Promise<RenderJob> {
  const res = await fetch(`/api/render/${encodeURIComponent(jobId)}`);
  if (!res.ok) throw new Error(await parseError(res));
  return renderJobSchema.parse(await res.json());
}
