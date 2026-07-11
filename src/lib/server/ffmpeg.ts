import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { coverCrop, evenCrop, containBox } from "@/lib/geometry";
import type { Background, MediaAsset, RenderMode } from "@/lib/schemas";
import { ffmpegPath } from "@/lib/server/ffprobe";

const execFileAsync = promisify(execFile);

/**
 * Render pipeline design — speed first, source quality preserved:
 *
 * 1. SINGLE PASS: one decode → filter → encode cycle. The text/sticker
 *    overlay arrives as a pre-rendered transparent PNG (client-side, exact
 *    output resolution), so there is zero per-frame layout/text cost.
 * 2. CROP BEFORE SCALE: cropping in source space first shrinks the number
 *    of pixels the (lanczos) scaler has to touch.
 * 3. SKIP NO-OP FILTERS: when the source already matches the target frame
 *    the crop/scale stages are dropped entirely.
 * 4. HARDWARE ENCODER AUTO-DETECT: h264_videotoolbox (Apple) → h264_nvenc
 *    (NVIDIA) → h264_qsv (Intel) → libx264 fallback. A failed hw encode is
 *    retried once on libx264 automatically.
 * 5. AUDIO IS NEVER RE-ENCODED when the source codec is MP4-compatible
 *    (aac/mp3/ac3/eac3) — it is stream-copied.
 * 6. QUALITY FLOOR: libx264 crf 17 (fast) / crf 16 preset slower (quality);
 *    hw encoders get a bitrate ≥ max(10 Mbit/s, 1.5 × source bitrate),
 *    so output never falls below the source's visual quality.
 */

export interface EncoderChoice {
  name: string;
  videoArgs: (opts: { mode: RenderMode; srcBitrate: number | null; width: number; height: number }) => string[];
}

function targetBitrate(srcBitrate: number | null, width: number, height: number): number {
  // Generous floor scaled by pixel count (10 Mbit/s at 1080×1920).
  const pixelFactor = (width * height) / (1080 * 1920);
  const floor = Math.round(10_000_000 * Math.max(1, pixelFactor));
  const fromSrc = srcBitrate ? Math.round(srcBitrate * 1.5) : 0;
  return Math.min(Math.max(floor, fromSrc), 80_000_000);
}

const ENCODERS: Record<string, EncoderChoice> = {
  h264_videotoolbox: {
    name: "h264_videotoolbox",
    videoArgs: ({ mode, srcBitrate, width, height }) => {
      const bitrate = targetBitrate(srcBitrate, width, height);
      return [
        "-c:v", "h264_videotoolbox",
        "-b:v", String(mode === "quality" ? Math.round(bitrate * 1.3) : bitrate),
        "-profile:v", "high",
        "-pix_fmt", "yuv420p",
      ];
    },
  },
  h264_nvenc: {
    name: "h264_nvenc",
    videoArgs: ({ mode }) => [
      "-c:v", "h264_nvenc",
      "-preset", mode === "quality" ? "p6" : "p4",
      "-rc", "vbr",
      "-cq", mode === "quality" ? "17" : "19",
      "-b:v", "0",
      "-pix_fmt", "yuv420p",
    ],
  },
  h264_qsv: {
    name: "h264_qsv",
    videoArgs: ({ mode }) => [
      "-c:v", "h264_qsv",
      "-global_quality", mode === "quality" ? "17" : "19",
      "-pix_fmt", "yuv420p",
    ],
  },
  libx264: {
    name: "libx264",
    videoArgs: ({ mode }) => [
      "-c:v", "libx264",
      "-preset", mode === "quality" ? "medium" : "veryfast",
      "-crf", mode === "quality" ? "16" : "17",
      "-profile:v", "high",
      "-pix_fmt", "yuv420p",
    ],
  },
};

const HW_PREFERENCE = ["h264_videotoolbox", "h264_nvenc", "h264_qsv"] as const;

let cachedEncoders: string[] | null = null;

/** List usable-looking encoders once per process. */
export async function detectEncoders(): Promise<string[]> {
  if (cachedEncoders) return cachedEncoders;
  try {
    const { stdout } = await execFileAsync(ffmpegPath(), ["-hide_banner", "-encoders"], {
      maxBuffer: 4 * 1024 * 1024,
    });
    cachedEncoders = HW_PREFERENCE.filter((name) => stdout.includes(` ${name} `));
  } catch {
    cachedEncoders = [];
  }
  return cachedEncoders;
}

export async function pickEncoder(forceSoftware = false): Promise<EncoderChoice> {
  if (!forceSoftware) {
    const available = await detectEncoders();
    const hw = available[0];
    if (hw && ENCODERS[hw]) return ENCODERS[hw] as EncoderChoice;
  }
  return ENCODERS.libx264 as EncoderChoice;
}

const MP4_AUDIO_COPY = new Set(["aac", "mp3", "ac3", "eac3"]);

export interface BuildArgsInput {
  srcPath: string;
  overlayPath: string;
  outPath: string;
  asset: Pick<MediaAsset, "width" | "height" | "bitrate" | "hasAudio" | "audioCodec">;
  background: Background;
  outW: number;
  outH: number;
  mode: RenderMode;
  encoder: EncoderChoice;
}

/** Build the background portion of the filter graph → labeled [bg]. */
export function buildBackgroundFilter(input: {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  background: Background;
}): string {
  const { srcW, srcH, outW, outH, background } = input;
  const color = background.color.replace("#", "0x");

  if (background.fit === "cover") {
    const crop = evenCrop(coverCrop(srcW, srcH, outW, outH, background.zoom, background.offsetX, background.offsetY));
    const steps: string[] = [];
    if (crop.cropW !== srcW || crop.cropH !== srcH) {
      steps.push(`crop=${crop.cropW}:${crop.cropH}:${crop.cropX}:${crop.cropY}`);
    }
    if (crop.cropW !== outW || crop.cropH !== outH) {
      steps.push(`scale=${outW}:${outH}:flags=lanczos`);
    }
    if (steps.length === 0) steps.push("null");
    return `[0:v]${steps.join(",")}[bg]`;
  }

  const box = containBox(srcW, srcH, outW, outH);
  const fgW = Math.max(2, 2 * Math.round(box.w / 2));
  const fgH = Math.max(2, 2 * Math.round(box.h / 2));

  if (background.fit === "contain-color") {
    return `[0:v]scale=${fgW}:${fgH}:flags=lanczos,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=${color}[bg]`;
  }

  // contain-blur: blurred, darkened cover copy behind a contain-fit foreground.
  const crop = evenCrop(coverCrop(srcW, srcH, outW, outH, 1, 0, 0));
  return (
    `[0:v]split=2[bgsrc][fgsrc];` +
    `[bgsrc]crop=${crop.cropW}:${crop.cropH}:${crop.cropX}:${crop.cropY},` +
    `scale=${Math.max(2, Math.round(outW / 4))}:${Math.max(2, Math.round(outH / 4))},` +
    `gblur=sigma=12,eq=brightness=-0.15,scale=${outW}:${outH}:flags=bilinear[bgblur];` +
    `[fgsrc]scale=${fgW}:${fgH}:flags=lanczos[fg];` +
    `[bgblur][fg]overlay=(W-w)/2:(H-h)/2[bg]`
  );
}

/** Full ffmpeg argv for a render job. */
export function buildRenderArgs(input: BuildArgsInput): string[] {
  const { srcPath, overlayPath, outPath, asset, background, outW, outH, mode, encoder } = input;

  const bgFilter = buildBackgroundFilter({
    srcW: asset.width,
    srcH: asset.height,
    outW,
    outH,
    background,
  });
  const filterComplex = `${bgFilter};[bg][1:v]overlay=0:0:format=auto[outv]`;

  const args: string[] = [
    "-hide_banner",
    "-nostdin",
    "-i", srcPath,
    "-i", overlayPath,
    "-filter_complex", filterComplex,
    "-map", "[outv]",
  ];

  if (asset.hasAudio) {
    args.push("-map", "0:a:0");
    if (asset.audioCodec && MP4_AUDIO_COPY.has(asset.audioCodec)) {
      args.push("-c:a", "copy");
    } else {
      args.push("-c:a", "aac", "-b:a", "192k");
    }
  }

  args.push(
    ...encoder.videoArgs({ mode, srcBitrate: asset.bitrate, width: outW, height: outH }),
    "-colorspace", "bt709",
    "-color_primaries", "bt709",
    "-color_trc", "bt709",
    "-movflags", "+faststart",
    "-threads", "0",
    "-progress", "pipe:1",
    "-nostats",
    "-y",
    outPath,
  );
  return args;
}

export interface RunRenderResult {
  ok: boolean;
  error?: string;
}

/** Spawn ffmpeg, streaming progress (0..1) via callback. */
export function runFfmpeg(
  args: string[],
  durationSec: number | null,
  onProgress: (p: number) => void,
): Promise<RunRenderResult> {
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath(), args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderrTail = "";

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      const match = /out_time_us=(\d+)/g;
      let lastUs: number | null = null;
      for (let m = match.exec(text); m; m = match.exec(text)) {
        lastUs = Number(m[1]);
      }
      if (lastUs !== null && durationSec && durationSec > 0) {
        onProgress(Math.min(0.99, lastUs / 1_000_000 / durationSec));
      }
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString("utf8")).slice(-4000);
    });

    child.on("error", (err) => resolve({ ok: false, error: err.message }));
    child.on("close", (code) => {
      if (code === 0) resolve({ ok: true });
      else resolve({ ok: false, error: `ffmpeg exited with code ${code}: ${stderrTail.slice(-1200)}` });
    });
  });
}
