import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { renderJobSchema, type MediaAsset, type RenderJob, type RenderRequest } from "@/lib/schemas";
import { getPreset } from "@/lib/presets";
import { newId, isSafeId } from "@/lib/id";
import { assetMediaPath, ensureStorageDirs, rendersDir } from "@/lib/server/storage";
import { buildRenderArgs, pickEncoder, runFfmpeg } from "@/lib/server/ffmpeg";

/**
 * In-process render queue with on-disk job state.
 * - Serialized by RENDER_CONCURRENCY (default 1 — a single ffmpeg already
 *   saturates all cores; queueing beats thrashing).
 * - State transitions are guarded (queued→processing→done|error) so a job
 *   can never be picked up twice — the classic duplicate-processing bug.
 * - The map lives on globalThis so Next.js dev hot-reload keeps one queue.
 */

interface QueueState {
  jobs: Map<string, RenderJob>;
  pending: string[];
  running: number;
}

const globalStore = globalThis as typeof globalThis & { __renderQueue?: QueueState };

function state(): QueueState {
  if (!globalStore.__renderQueue) {
    globalStore.__renderQueue = { jobs: new Map(), pending: [], running: 0 };
  }
  return globalStore.__renderQueue;
}

function concurrency(): number {
  const n = Number(process.env.RENDER_CONCURRENCY || 1);
  return Number.isFinite(n) && n >= 1 ? Math.min(4, Math.floor(n)) : 1;
}

export function jobDir(jobId: string): string {
  if (!isSafeId(jobId)) throw new Error("invalid job id");
  return path.join(rendersDir(), jobId);
}

export function jobOutputPath(jobId: string): string {
  return path.join(jobDir(jobId), "out.mp4");
}

async function persistJob(job: RenderJob): Promise<void> {
  await fsp.writeFile(path.join(jobDir(job.id), "job.json"), JSON.stringify(job, null, 2), "utf8");
}

export async function getJob(jobId: string): Promise<RenderJob | null> {
  if (!isSafeId(jobId)) return null;
  const inMemory = state().jobs.get(jobId);
  if (inMemory) return inMemory;
  // Fall back to disk (survives server restarts for finished jobs).
  try {
    const raw = await fsp.readFile(path.join(jobDir(jobId), "job.json"), "utf8");
    const job = renderJobSchema.parse(JSON.parse(raw));
    if (job.status === "queued" || job.status === "processing") {
      // The process that owned it is gone.
      return { ...job, status: "error", error: "server restarted during render" };
    }
    return job;
  } catch {
    return null;
  }
}

/** Create a job from a validated request + resolved asset, then enqueue it. */
export async function createRenderJob(req: RenderRequest, asset: MediaAsset): Promise<RenderJob> {
  ensureStorageDirs();
  const preset = getPreset(req.preset);
  const outW = preset.width * req.scale;
  const outH = preset.height * req.scale;

  const job: RenderJob = {
    id: newId("job"),
    status: "queued",
    progress: 0,
    error: null,
    outputUrl: null,
    encoder: null,
    width: outW,
    height: outH,
    assetId: asset.id,
    mode: req.mode,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
  };

  const dir = jobDir(job.id);
  await fsp.mkdir(dir, { recursive: true });

  const base64 = req.overlayPng.slice("data:image/png;base64,".length);
  await fsp.writeFile(path.join(dir, "overlay.png"), Buffer.from(base64, "base64"));
  await fsp.writeFile(
    path.join(dir, "input.json"),
    JSON.stringify({ background: req.background, assetId: asset.id, mode: req.mode, outW, outH }, null, 2),
    "utf8",
  );

  const s = state();
  s.jobs.set(job.id, job);
  await persistJob(job);
  s.pending.push(job.id);
  void pump(assetLookupOnce(asset));
  return job;
}

/** The queue only ever renders assets it was handed at enqueue time. */
function assetLookupOnce(asset: MediaAsset): (id: string) => MediaAsset | null {
  return (id) => (id === asset.id ? asset : null);
}

function update(jobId: string, patch: Partial<RenderJob>): RenderJob | null {
  const s = state();
  const current = s.jobs.get(jobId);
  if (!current) return null;
  const next = { ...current, ...patch };
  s.jobs.set(jobId, next);
  return next;
}

async function pump(lookupAsset: (id: string) => MediaAsset | null): Promise<void> {
  const s = state();
  if (s.running >= concurrency()) return;
  const jobId = s.pending.shift();
  if (!jobId) return;

  // Conditional transition: only queued jobs may start.
  const job = s.jobs.get(jobId);
  if (!job || job.status !== "queued") {
    void pump(lookupAsset);
    return;
  }

  s.running += 1;
  const started = update(jobId, { status: "processing", startedAt: Date.now() });
  if (started) await persistJob(started);

  try {
    await runJob(jobId, lookupAsset);
  } finally {
    s.running -= 1;
    void pump(lookupAsset);
  }
}

async function runJob(jobId: string, lookupAsset: (id: string) => MediaAsset | null): Promise<void> {
  const s = state();
  const job = s.jobs.get(jobId);
  if (!job) return;

  const finish = async (patch: Partial<RenderJob>) => {
    const done = update(jobId, { ...patch, finishedAt: Date.now() });
    if (done) await persistJob(done);
  };

  const asset = lookupAsset(job.assetId);
  if (!asset) {
    await finish({ status: "error", error: "asset not found" });
    return;
  }

  const dir = jobDir(jobId);
  const inputRaw = await fsp.readFile(path.join(dir, "input.json"), "utf8");
  const input = JSON.parse(inputRaw) as { background: RenderRequest["background"] };
  const srcPath = assetMediaPath(asset);
  if (!fs.existsSync(srcPath)) {
    await finish({ status: "error", error: "source media file missing" });
    return;
  }

  let lastPersist = 0;
  const onProgress = (p: number) => {
    const updated = update(jobId, { progress: p });
    const now = Date.now();
    if (updated && now - lastPersist > 1500) {
      lastPersist = now;
      void persistJob(updated);
    }
  };

  // Try the fastest available encoder; fall back to libx264 exactly once
  // (hw encoders can be listed but unusable, e.g. nvenc without a GPU).
  for (const forceSoftware of [false, true]) {
    const encoder = await pickEncoder(forceSoftware);
    update(jobId, { encoder: encoder.name });
    const args = buildRenderArgs({
      srcPath,
      overlayPath: path.join(dir, "overlay.png"),
      outPath: jobOutputPath(jobId),
      asset,
      background: input.background,
      outW: job.width,
      outH: job.height,
      mode: job.mode,
      encoder,
    });
    const result = await runFfmpeg(args, asset.duration, onProgress);
    if (result.ok) {
      await finish({
        status: "done",
        progress: 1,
        outputUrl: `/api/render/${jobId}/download`,
        encoder: encoder.name,
      });
      return;
    }
    if (encoder.name === "libx264") {
      await finish({ status: "error", error: result.error ?? "render failed" });
      return;
    }
    // else: loop once more with libx264
  }
}
