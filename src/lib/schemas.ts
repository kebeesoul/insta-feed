import { z } from "zod";

/**
 * Shared front/back contract. Every API boundary validates with these
 * schemas: the client builds requests from the same types the server
 * parses, so the two sides cannot drift apart silently.
 */

// ---------------------------------------------------------------- canvas

export const canvasPresetIdSchema = z.enum(["story-9x16", "feed-4x5"]);
export type CanvasPresetIdT = z.infer<typeof canvasPresetIdSchema>;

// ---------------------------------------------------------------- layers

export const textAlignSchema = z.enum(["left", "center", "right"]);
export type TextAlign = z.infer<typeof textAlignSchema>;

const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "hex color expected");

export const textBgSchema = z.object({
  enabled: z.boolean(),
  color: hexColor,
  opacity: z.number().min(0).max(1),
  paddingX: z.number().min(0).max(200),
  paddingY: z.number().min(0).max(200),
  radius: z.number().min(0).max(100),
});

export const textStrokeSchema = z.object({
  enabled: z.boolean(),
  color: hexColor,
  width: z.number().min(0).max(40),
});

export const textShadowSchema = z.object({
  enabled: z.boolean(),
  color: hexColor,
  blur: z.number().min(0).max(120),
  offsetX: z.number().min(-100).max(100),
  offsetY: z.number().min(-100).max(100),
});

export const textLayerSchema = z.object({
  id: z.string().min(1),
  type: z.literal("text"),
  text: z.string(),
  /** Anchor = center of the text block, in canvas px (1080-wide space × scale 1). */
  x: z.number(),
  y: z.number(),
  rotation: z.number().min(-180).max(180),
  opacity: z.number().min(0).max(1),
  fontId: z.string().min(1),
  weight: z.number().int().min(100).max(900),
  size: z.number().min(8).max(400),
  letterSpacing: z.number().min(-20).max(80),
  lineHeight: z.number().min(0.8).max(3),
  align: textAlignSchema,
  color: hexColor,
  /** Wrap width in canvas px. 0 = no wrapping (explicit newlines only). */
  maxWidth: z.number().min(0).max(2160),
  bg: textBgSchema,
  stroke: textStrokeSchema,
  shadow: textShadowSchema,
});
export type TextLayer = z.infer<typeof textLayerSchema>;

export const imageLayerSchema = z.object({
  id: z.string().min(1),
  type: z.literal("image"),
  assetId: z.string().min(1),
  x: z.number(),
  y: z.number(),
  rotation: z.number().min(-180).max(180),
  opacity: z.number().min(0).max(1),
  /** Display width in canvas px; height follows the asset's aspect ratio. */
  width: z.number().min(8).max(4320),
});
export type ImageLayer = z.infer<typeof imageLayerSchema>;

export const layerSchema = z.discriminatedUnion("type", [textLayerSchema, imageLayerSchema]);
export type Layer = z.infer<typeof layerSchema>;

// ---------------------------------------------------------------- background

export const backgroundFitSchema = z.enum(["cover", "contain-blur", "contain-color"]);
export type BackgroundFit = z.infer<typeof backgroundFitSchema>;

export const backgroundSchema = z.object({
  assetId: z.string().nullable(),
  fit: backgroundFitSchema,
  /** Extra zoom into the cover crop (1 = exact cover). */
  zoom: z.number().min(1).max(3),
  /** Pan within the crop head-room, -1..1 (0 = centered). */
  offsetX: z.number().min(-1).max(1),
  offsetY: z.number().min(-1).max(1),
  /** Canvas/letterbox color. */
  color: hexColor,
});
export type Background = z.infer<typeof backgroundSchema>;

export const scrimSchema = z.object({
  enabled: z.boolean(),
  /** Max darkness at the very bottom, 0..1. */
  strength: z.number().min(0).max(1),
  /** Fraction of canvas height the gradient climbs, 0..1. */
  height: z.number().min(0).max(1),
});
export type Scrim = z.infer<typeof scrimSchema>;

// ---------------------------------------------------------------- project

export const projectSchema = z.object({
  version: z.literal(1),
  preset: canvasPresetIdSchema,
  background: backgroundSchema,
  scrim: scrimSchema,
  layers: z.array(layerSchema).max(64),
});
export type Project = z.infer<typeof projectSchema>;

// ---------------------------------------------------------------- media

export const mediaKindSchema = z.enum(["image", "video"]);
export type MediaKind = z.infer<typeof mediaKindSchema>;

export const mediaAssetSchema = z.object({
  id: z.string().min(1),
  kind: mediaKindSchema,
  fileName: z.string(),
  ext: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Video only (seconds). */
  duration: z.number().nullable(),
  fps: z.number().nullable(),
  /** Video stream bitrate in bit/s when known. */
  bitrate: z.number().nullable(),
  hasAudio: z.boolean(),
  audioCodec: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative(),
  /** Streaming URL served by the backend. */
  url: z.string(),
  createdAt: z.number(),
});
export type MediaAsset = z.infer<typeof mediaAssetSchema>;

export const importUrlRequestSchema = z.object({
  url: z.string().url().max(4096),
});
export type ImportUrlRequest = z.infer<typeof importUrlRequestSchema>;

// ---------------------------------------------------------------- render

export const renderModeSchema = z.enum(["fast", "quality"]);
export type RenderMode = z.infer<typeof renderModeSchema>;

export const renderRequestSchema = z.object({
  assetId: z.string().min(1),
  preset: canvasPresetIdSchema,
  /** 1 = 1080-wide output, 2 = 2160-wide output. */
  scale: z.union([z.literal(1), z.literal(2)]),
  background: backgroundSchema,
  /**
   * Flattened overlay (scrim + every layer) rendered client-side at the exact
   * output resolution, as a PNG data URL. The server composites it in a single
   * ffmpeg pass — no per-frame text rendering, which is the core speed win.
   */
  overlayPng: z.string().startsWith("data:image/png;base64,").max(64 * 1024 * 1024),
  mode: renderModeSchema,
});
export type RenderRequest = z.infer<typeof renderRequestSchema>;

export const renderJobStatusSchema = z.enum(["queued", "processing", "done", "error"]);
export type RenderJobStatus = z.infer<typeof renderJobStatusSchema>;

export const renderJobSchema = z.object({
  id: z.string().min(1),
  status: renderJobStatusSchema,
  progress: z.number().min(0).max(1),
  error: z.string().nullable(),
  /** Download URL once done. */
  outputUrl: z.string().nullable(),
  /** Encoder actually used (e.g. h264_videotoolbox, libx264). */
  encoder: z.string().nullable(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  assetId: z.string(),
  mode: renderModeSchema,
  createdAt: z.number(),
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
});
export type RenderJob = z.infer<typeof renderJobSchema>;

export const apiErrorSchema = z.object({
  error: z.string(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
