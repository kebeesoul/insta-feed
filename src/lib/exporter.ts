import { coverCrop, containBox } from "@/lib/geometry";
import { cssFont, getFont, nearestWeight } from "@/lib/fonts";
import { getPreset } from "@/lib/presets";
import { layoutTextBlock, lineLeft, measureLine, supportsNativeLetterSpacing } from "@/lib/textlayout";
import type { ImageLayer, MediaAsset, Project, Scrim, TextLayer } from "@/lib/schemas";

/**
 * Canvas2D compositor. Draws the exact same model the DOM preview shows:
 * - full composite (background + scrim + layers) → PNG/JPG export for
 *   photo posts (instant, no server round-trip);
 * - overlay-only composite (transparent background, scrim + layers) → the
 *   PNG the server lays over the video in a single ffmpeg pass.
 */

export type ElementMap = Record<string, HTMLImageElement>;

/** Matches the ffmpeg contain-blur branch (quarter-res gaussian, darkened). */
export const BLUR_SIGMA_QUARTER_RES = 12;
export const BLUR_DARKEN = 0.15;

export function hexToRgba(hex: string, alpha: number): string {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const baseAlpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return `rgba(${r}, ${g}, ${b}, ${(baseAlpha * alpha).toFixed(4)})`;
}

/** Preload every font used by the project so canvas drawing is exact. */
export async function ensureProjectFonts(project: Project): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const loads: Promise<unknown>[] = [];
  for (const layer of project.layers) {
    if (layer.type !== "text") continue;
    const font = getFont(layer.fontId);
    const spec = `${nearestWeight(font, layer.weight)} ${Math.round(layer.size)}px "${font.family}"`;
    loads.push(document.fonts.load(spec, layer.text || "가나다ABC").catch(() => undefined));
  }
  await Promise.all(loads);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawLineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing: number,
  mode: "fill" | "stroke",
): void {
  const paint = (t: string, px: number, py: number) => {
    if (mode === "fill") ctx.fillText(t, px, py);
    else ctx.strokeText(t, px, py);
  };
  if (letterSpacing === 0 || supportsNativeLetterSpacing(ctx)) {
    paint(text, x, y);
    return;
  }
  // Manual letter-spacing fallback (Safari)
  let cx = x;
  for (const ch of Array.from(text)) {
    paint(ch, cx, y);
    cx += ctx.measureText(ch).width + letterSpacing;
  }
}

export function drawTextLayer(ctx: CanvasRenderingContext2D, layer: TextLayer): void {
  if (layer.text.trim().length === 0 || layer.opacity <= 0) return;
  ctx.save();
  ctx.translate(layer.x, layer.y);
  ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.globalAlpha = layer.opacity;

  const layout = layoutTextBlock(ctx, layer);
  ctx.font = cssFont(layer.fontId, layer.weight, layout.fontPx);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const top = -layout.blockH / 2;

  // 1. Per-line background boxes (Instagram caption style)
  if (layer.bg.enabled) {
    ctx.fillStyle = hexToRgba(layer.bg.color, layer.bg.opacity);
    layout.lines.forEach((line, i) => {
      if (line.trim().length === 0) return;
      const lineW = layout.lineWidths[i] ?? 0;
      const centerY = top + (i + 0.5) * layout.lineHeightPx;
      const lx = lineLeft(layout, i, layer.align);
      roundRectPath(
        ctx,
        lx - layer.bg.paddingX,
        centerY - layout.boxH / 2,
        lineW + layer.bg.paddingX * 2,
        layout.boxH,
        layer.bg.radius,
      );
      ctx.fill();
    });
  }

  // 2. Shadow (applied to text paint only, not the bg boxes)
  if (layer.shadow.enabled) {
    ctx.shadowColor = hexToRgba(layer.shadow.color, 1);
    ctx.shadowBlur = layer.shadow.blur;
    ctx.shadowOffsetX = layer.shadow.offsetX;
    ctx.shadowOffsetY = layer.shadow.offsetY;
  }

  // 3. Stroke under fill
  if (layer.stroke.enabled && layer.stroke.width > 0) {
    ctx.strokeStyle = hexToRgba(layer.stroke.color, 1);
    ctx.lineWidth = layer.stroke.width * 2;
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    layout.lines.forEach((line, i) => {
      const centerY = top + (i + 0.5) * layout.lineHeightPx;
      drawLineText(ctx, line, lineLeft(layout, i, layer.align), centerY, layer.letterSpacing, "stroke");
    });
  }

  // 4. Fill
  ctx.fillStyle = hexToRgba(layer.color, 1);
  layout.lines.forEach((line, i) => {
    const centerY = top + (i + 0.5) * layout.lineHeightPx;
    drawLineText(ctx, line, lineLeft(layout, i, layer.align), centerY, layer.letterSpacing, "fill");
  });

  ctx.restore();
}

export function drawImageLayer(ctx: CanvasRenderingContext2D, layer: ImageLayer, img: HTMLImageElement): void {
  if (layer.opacity <= 0) return;
  const natW = img.naturalWidth || 1;
  const natH = img.naturalHeight || 1;
  const w = layer.width;
  const h = (w * natH) / natW;
  ctx.save();
  ctx.translate(layer.x, layer.y);
  ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.globalAlpha = layer.opacity;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

export function drawScrim(ctx: CanvasRenderingContext2D, scrim: Scrim, w: number, h: number): void {
  if (!scrim.enabled || scrim.strength <= 0 || scrim.height <= 0) return;
  const startY = h * (1 - scrim.height);
  const gradient = ctx.createLinearGradient(0, startY, 0, h);
  gradient.addColorStop(0, "rgba(0,0,0,0)");
  gradient.addColorStop(1, `rgba(0,0,0,${scrim.strength.toFixed(4)})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, startY, w, h);
}

export function drawBackgroundImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  project: Project,
  w: number,
  h: number,
): void {
  const bg = project.background;
  const srcW = img.naturalWidth || 1;
  const srcH = img.naturalHeight || 1;

  ctx.fillStyle = bg.color;
  ctx.fillRect(0, 0, w, h);

  if (bg.fit === "cover") {
    const crop = coverCrop(srcW, srcH, w, h, bg.zoom, bg.offsetX, bg.offsetY);
    ctx.drawImage(img, crop.cropX, crop.cropY, crop.cropW, crop.cropH, 0, 0, w, h);
    return;
  }

  if (bg.fit === "contain-blur") {
    // Quarter-res gaussian → stretch, mirroring the ffmpeg graph.
    const q = document.createElement("canvas");
    q.width = Math.max(2, Math.round(w / 4));
    q.height = Math.max(2, Math.round(h / 4));
    const qctx = q.getContext("2d");
    if (qctx) {
      const crop = coverCrop(srcW, srcH, q.width, q.height, 1, 0, 0);
      qctx.filter = `blur(${BLUR_SIGMA_QUARTER_RES}px)`;
      qctx.drawImage(img, crop.cropX, crop.cropY, crop.cropW, crop.cropH, 0, 0, q.width, q.height);
      qctx.filter = "none";
      qctx.fillStyle = `rgba(0,0,0,${BLUR_DARKEN})`;
      qctx.fillRect(0, 0, q.width, q.height);
      ctx.drawImage(q, 0, 0, w, h);
    }
  }

  const box = containBox(srcW, srcH, w, h);
  ctx.drawImage(img, box.x, box.y, box.w, box.h);
}

export interface ComposeOptions {
  /** Output multiplier over the preset resolution (1 or 2). */
  scale: number;
  /** false → transparent background + scrim + layers (video overlay). */
  includeBackground: boolean;
}

export function renderProjectToCanvas(
  project: Project,
  assets: Record<string, MediaAsset>,
  elements: ElementMap,
  opts: ComposeOptions,
): HTMLCanvasElement {
  const preset = getPreset(project.preset);
  const canvas = document.createElement("canvas");
  canvas.width = preset.width * opts.scale;
  canvas.height = preset.height * opts.scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");

  ctx.scale(opts.scale, opts.scale);
  const w = preset.width;
  const h = preset.height;

  if (opts.includeBackground) {
    const bgAssetId = project.background.assetId;
    const el = bgAssetId ? elements[bgAssetId] : undefined;
    if (el) {
      drawBackgroundImage(ctx, el, project, w, h);
    } else {
      ctx.fillStyle = project.background.color;
      ctx.fillRect(0, 0, w, h);
    }
  }

  drawScrim(ctx, project.scrim, w, h);

  for (const layer of project.layers) {
    if (layer.type === "text") {
      drawTextLayer(ctx, layer);
    } else {
      const el = elements[layer.assetId];
      if (el) drawImageLayer(ctx, layer, el);
    }
  }
  return canvas;
}

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`이미지를 불러올 수 없습니다: ${url}`));
    img.src = url;
  });
}

/** Load HTMLImageElements for the background (if image) and image layers. */
export async function loadProjectElements(
  project: Project,
  assets: Record<string, MediaAsset>,
): Promise<ElementMap> {
  const ids = new Set<string>();
  const bgId = project.background.assetId;
  if (bgId && assets[bgId]?.kind === "image") ids.add(bgId);
  for (const layer of project.layers) {
    if (layer.type === "image") ids.add(layer.assetId);
  }
  const map: ElementMap = {};
  await Promise.all(
    Array.from(ids).map(async (id) => {
      const asset = assets[id];
      if (!asset) return;
      try {
        map[id] = await loadImageElement(asset.url);
      } catch {
        /* missing asset — skipped, preview shows placeholder */
      }
    }),
  );
  return map;
}

/** Photo export — full composite as PNG or JPG blob. */
export async function exportImageBlob(
  project: Project,
  assets: Record<string, MediaAsset>,
  format: "png" | "jpg",
  scale: 1 | 2,
): Promise<Blob> {
  await ensureProjectFonts(project);
  const elements = await loadProjectElements(project, assets);
  const canvas = renderProjectToCanvas(project, assets, elements, { scale, includeBackground: true });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("export failed"))),
      format === "png" ? "image/png" : "image/jpeg",
      format === "jpg" ? 0.95 : undefined,
    );
  });
}

/** Video overlay — transparent PNG (scrim + layers) at output resolution. */
export async function exportOverlayDataUrl(
  project: Project,
  assets: Record<string, MediaAsset>,
  scale: 1 | 2,
): Promise<string> {
  await ensureProjectFonts(project);
  const elements = await loadProjectElements(project, assets);
  const canvas = renderProjectToCanvas(project, assets, elements, { scale, includeBackground: false });
  return canvas.toDataURL("image/png");
}
