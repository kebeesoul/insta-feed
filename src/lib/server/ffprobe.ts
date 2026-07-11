import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { MediaKind } from "@/lib/schemas";

const execFileAsync = promisify(execFile);

export function ffprobePath(): string {
  return process.env.FFPROBE_PATH || "ffprobe";
}

export function ffmpegPath(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

export interface ProbeResult {
  kind: MediaKind;
  /** Display dimensions (rotation metadata applied). */
  width: number;
  height: number;
  duration: number | null;
  fps: number | null;
  bitrate: number | null;
  hasAudio: boolean;
  audioCodec: string | null;
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  nb_frames?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  bit_rate?: string;
  duration?: string;
  side_data_list?: Array<{ side_data_type?: string; rotation?: number }>;
  tags?: Record<string, string>;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { format_name?: string; duration?: string; bit_rate?: string };
}

const IMAGE_CODECS = new Set(["png", "mjpeg", "webp", "bmp", "tiff", "avif", "heic", "hevc_still"]);
const IMAGE_FORMATS = ["image2", "png_pipe", "webp_pipe", "bmp_pipe", "jpeg_pipe", "avif", "heic"];

function parseRate(rate: string | undefined): number | null {
  if (!rate) return null;
  const [num, den] = rate.split("/").map(Number);
  if (!num || !den || !Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  const fps = num / den;
  return Number.isFinite(fps) && fps > 0 && fps < 1000 ? Math.round(fps * 1000) / 1000 : null;
}

function streamRotation(stream: FfprobeStream): number {
  for (const sd of stream.side_data_list ?? []) {
    if (typeof sd.rotation === "number") return sd.rotation;
  }
  const tag = stream.tags?.rotate;
  if (tag) {
    const parsed = Number(tag);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/** Probe any media file (image or video) and normalize the result. */
export async function probeMedia(filePath: string): Promise<ProbeResult> {
  const { stdout } = await execFileAsync(
    ffprobePath(),
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  const data = JSON.parse(stdout) as FfprobeOutput;
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  if (!video || !video.width || !video.height) {
    throw new Error("no visual stream found in file");
  }
  const audio = streams.find((s) => s.codec_type === "audio");

  const formatName = data.format?.format_name ?? "";
  const nbFrames = video.nb_frames ? Number(video.nb_frames) : null;
  const duration = Number(video.duration ?? data.format?.duration ?? NaN);
  const isImageFormat = IMAGE_FORMATS.some((f) => formatName.includes(f));
  const isStillCodec = IMAGE_CODECS.has(video.codec_name ?? "");
  const singleFrame = nbFrames !== null && nbFrames <= 1;
  const kind: MediaKind =
    isImageFormat || (isStillCodec && (singleFrame || !Number.isFinite(duration)))
      ? "image"
      : "video";

  const rotation = Math.abs(streamRotation(video)) % 180;
  const swapped = rotation === 90;
  const width = swapped ? video.height : video.width;
  const height = swapped ? video.width : video.height;

  const fps = kind === "video" ? parseRate(video.avg_frame_rate) ?? parseRate(video.r_frame_rate) : null;
  const bitrate = Number(video.bit_rate ?? data.format?.bit_rate ?? NaN);

  return {
    kind,
    width,
    height,
    duration: kind === "video" && Number.isFinite(duration) ? duration : null,
    fps,
    bitrate: Number.isFinite(bitrate) && bitrate > 0 ? bitrate : null,
    hasAudio: Boolean(audio),
    audioCodec: audio?.codec_name ?? null,
  };
}
