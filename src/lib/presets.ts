/** Canvas presets — the two Instagram feed formats this tool targets. */

export type CanvasPresetId = "story-9x16" | "feed-4x5";

export interface CanvasPreset {
  id: CanvasPresetId;
  /** UI label, reference-style. */
  label: string;
  short: string;
  width: number;
  height: number;
}

export const CANVAS_PRESETS: Record<CanvasPresetId, CanvasPreset> = {
  "story-9x16": {
    id: "story-9x16",
    label: "Instagram 스토리·릴스 9:16 (1080×1920)",
    short: "9:16",
    width: 1080,
    height: 1920,
  },
  "feed-4x5": {
    id: "feed-4x5",
    label: "Instagram 피드 4:5 (1080×1350)",
    short: "4:5",
    width: 1080,
    height: 1350,
  },
};

export const CANVAS_PRESET_IDS = Object.keys(CANVAS_PRESETS) as CanvasPresetId[];

export function getPreset(id: CanvasPresetId): CanvasPreset {
  return CANVAS_PRESETS[id];
}

/** Safe-area margin (px at 1080-wide canvas) — mirrors Instagram UI dead zones. */
export const SAFE_MARGIN_X = 64;
export const SAFE_MARGIN_TOP = 192;
export const SAFE_MARGIN_BOTTOM = 256;
