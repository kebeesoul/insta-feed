import { newId } from "@/lib/id";
import type { Project, TextLayer } from "@/lib/schemas";
import { getPreset, type CanvasPresetId } from "@/lib/presets";

/** Factory defaults for new text layers (values match the reference look). */
export function defaultTextLayer(canvasW: number, canvasH: number): TextLayer {
  return {
    id: newId("txt"),
    type: "text",
    text: "텍스트를 입력하세요",
    x: canvasW / 2,
    y: canvasH / 2,
    rotation: 0,
    opacity: 1,
    fontId: "noto-sans-kr",
    weight: 700,
    size: 56,
    letterSpacing: 0,
    lineHeight: 1.3,
    align: "center",
    color: "#ffffff",
    maxWidth: 0,
    bg: { enabled: false, color: "#000000", opacity: 0.6, paddingX: 28, paddingY: 12, radius: 12 },
    stroke: { enabled: false, color: "#000000", width: 6 },
    shadow: { enabled: true, color: "#000000", blur: 24, offsetX: 0, offsetY: 4 },
  };
}

/**
 * Default document — mirrors the reference video's starting template:
 * NOTICE badge (top-left), @your_id (top-right), centered title and
 * boxed subtitle near the bottom, with the bottom scrim enabled.
 */
export function defaultProject(presetId: CanvasPresetId = "story-9x16"): Project {
  const { width: W, height: H } = getPreset(presetId);
  const base = () => defaultTextLayer(W, H);

  const title: TextLayer = {
    ...base(),
    text: "여기에 제목이 들어갑니다",
    x: W / 2,
    y: H * 0.72,
    size: 64,
    weight: 900,
    shadow: { enabled: true, color: "#000000", blur: 28, offsetX: 0, offsetY: 4 },
  };

  const subtitle: TextLayer = {
    ...base(),
    text: "서브 문구를 입력하세요",
    x: W / 2,
    y: H * 0.795,
    size: 34,
    weight: 400,
    opacity: 0.95,
    bg: { enabled: true, color: "#000000", opacity: 0.45, paddingX: 26, paddingY: 12, radius: 8 },
    shadow: { enabled: false, color: "#000000", blur: 0, offsetX: 0, offsetY: 0 },
  };

  const badge: TextLayer = {
    ...base(),
    text: "NOTICE",
    x: W * 0.14,
    y: H * 0.055,
    size: 26,
    weight: 900,
    letterSpacing: 2,
    color: "#111111",
    bg: { enabled: true, color: "#ffffff", opacity: 1, paddingX: 22, paddingY: 10, radius: 100 },
    shadow: { enabled: false, color: "#000000", blur: 0, offsetX: 0, offsetY: 0 },
  };

  const handle: TextLayer = {
    ...base(),
    text: "@your_id",
    x: W * 0.86,
    y: H * 0.055,
    size: 24,
    weight: 500,
    opacity: 0.85,
    shadow: { enabled: true, color: "#000000", blur: 10, offsetX: 0, offsetY: 1 },
  };

  return {
    version: 1,
    preset: presetId,
    background: { assetId: null, fit: "cover", zoom: 1, offsetX: 0, offsetY: 0, color: "#000000" },
    scrim: { enabled: true, strength: 0.55, height: 0.35 },
    layers: [badge, handle, title, subtitle],
  };
}
