import type { Background } from "@/lib/schemas";

/**
 * Fit math shared by the DOM preview, the Canvas2D exporter and the ffmpeg
 * filter-graph builder. One implementation → the preview, the exported
 * image and the rendered video all frame the media identically.
 */

export interface CoverCrop {
  /** Crop window in SOURCE pixel space. */
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

export interface ContainBox {
  /** Placement of the scaled source inside the destination, in DEST px. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Compute the source crop window for "cover" fit with optional zoom and pan.
 * offsetX/offsetY ∈ [-1, 1] pan the window within the available head-room.
 */
export function coverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  zoom = 1,
  offsetX = 0,
  offsetY = 0,
): CoverCrop {
  const baseScale = Math.max(dstW / srcW, dstH / srcH);
  const scale = baseScale * Math.max(1, zoom);
  let cropW = dstW / scale;
  let cropH = dstH / scale;
  cropW = Math.min(cropW, srcW);
  cropH = Math.min(cropH, srcH);
  const slackX = srcW - cropW;
  const slackY = srcH - cropH;
  const cropX = (slackX / 2) * (1 + clamp(offsetX, -1, 1));
  const cropY = (slackY / 2) * (1 + clamp(offsetY, -1, 1));
  return { cropX, cropY, cropW, cropH };
}

/** Contain fit: scaled size and centered placement in destination space. */
export function containBox(srcW: number, srcH: number, dstW: number, dstH: number): ContainBox {
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

/** Round a crop window to even integers (required by most video encoders/filters). */
export function evenCrop(crop: CoverCrop): CoverCrop {
  const cropW = Math.max(2, 2 * Math.floor(crop.cropW / 2));
  const cropH = Math.max(2, 2 * Math.floor(crop.cropH / 2));
  const cropX = Math.max(0, Math.floor(crop.cropX));
  const cropY = Math.max(0, Math.floor(crop.cropY));
  return { cropX, cropY, cropW, cropH };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * CSS placement of a media element so that the coverCrop window fills a
 * preview box of size (boxW × boxH). Returns element size + top/left offsets.
 */
export function coverElementStyle(
  srcW: number,
  srcH: number,
  boxW: number,
  boxH: number,
  bg: Pick<Background, "zoom" | "offsetX" | "offsetY">,
): { width: number; height: number; left: number; top: number } {
  const { cropX, cropY, cropW } = coverCrop(srcW, srcH, boxW, boxH, bg.zoom, bg.offsetX, bg.offsetY);
  const scale = boxW / cropW;
  return {
    width: srcW * scale,
    height: srcH * scale,
    left: -cropX * scale,
    top: -cropY * scale,
  };
}
