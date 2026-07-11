import { cssFont } from "@/lib/fonts";
import type { TextLayer } from "@/lib/schemas";

/**
 * Text measurement + wrapping shared by the DOM preview and the Canvas2D
 * exporter. The preview pre-wraps lines with the exact same canvas metrics
 * the exporter uses, so what you see is what gets rendered.
 */

export interface TextBlockLayout {
  lines: string[];
  lineWidths: number[];
  /** Width of the widest line (text only, no padding). */
  blockW: number;
  /** lines.length × lineHeightPx. */
  blockH: number;
  lineHeightPx: number;
  fontPx: number;
  /** Height of the per-line background box (when bg enabled). */
  boxH: number;
}

export function supportsNativeLetterSpacing(ctx: CanvasRenderingContext2D): boolean {
  return "letterSpacing" in ctx;
}

/** Measure a single line honoring letter-spacing (native or manual). */
export function measureLine(ctx: CanvasRenderingContext2D, text: string, letterSpacing: number): number {
  if (text.length === 0) return 0;
  if (supportsNativeLetterSpacing(ctx)) {
    ctx.letterSpacing = `${letterSpacing}px`;
    // Chromium adds trailing spacing after the last glyph; subtract it so a
    // line's visual width (and centered alignment) is exact.
    return Math.max(0, ctx.measureText(text).width - letterSpacing);
  }
  if (letterSpacing === 0) return ctx.measureText(text).width;
  let width = 0;
  const chars = Array.from(text);
  for (const ch of chars) width += ctx.measureText(ch).width;
  return width + letterSpacing * Math.max(0, chars.length - 1);
}

/** Greedy wrap: words first, falling back to per-character for CJK runs. */
function wrapParagraph(
  ctx: CanvasRenderingContext2D,
  paragraph: string,
  maxWidth: number,
  letterSpacing: number,
): string[] {
  if (maxWidth <= 0 || measureLine(ctx, paragraph, letterSpacing) <= maxWidth) {
    return [paragraph];
  }
  const lines: string[] = [];
  let current = "";
  const pushCurrent = () => {
    if (current.length > 0) lines.push(current);
    current = "";
  };
  const words = paragraph.split(/(\s+)/).filter((w) => w.length > 0);
  for (const word of words) {
    const candidate = current + word;
    if (measureLine(ctx, candidate.trimEnd(), letterSpacing) <= maxWidth || current === "") {
      if (measureLine(ctx, candidate.trimEnd(), letterSpacing) <= maxWidth) {
        current = candidate;
        continue;
      }
      // Single over-long word (common with unspaced Korean) → char wrap.
      for (const ch of Array.from(word)) {
        const withChar = current + ch;
        if (measureLine(ctx, withChar, letterSpacing) <= maxWidth || current === "") {
          current = withChar;
        } else {
          pushCurrent();
          current = ch;
        }
      }
      continue;
    }
    pushCurrent();
    current = word.trimStart();
  }
  pushCurrent();
  return lines.length > 0 ? lines : [""];
}

/** Full block layout for a text layer. Sets ctx.font as a side effect. */
export function layoutTextBlock(ctx: CanvasRenderingContext2D, layer: TextLayer): TextBlockLayout {
  const fontPx = layer.size;
  ctx.font = cssFont(layer.fontId, layer.weight, fontPx);
  if (supportsNativeLetterSpacing(ctx)) ctx.letterSpacing = `${layer.letterSpacing}px`;

  const paragraphs = layer.text.replace(/\r\n?/g, "\n").split("\n");
  const lines: string[] = [];
  for (const p of paragraphs) {
    lines.push(...wrapParagraph(ctx, p, layer.maxWidth, layer.letterSpacing));
  }

  const lineHeightPx = fontPx * layer.lineHeight;
  const lineWidths = lines.map((line) => measureLine(ctx, line, layer.letterSpacing));
  const blockW = lineWidths.reduce((a, b) => Math.max(a, b), 0);
  return {
    lines,
    lineWidths,
    blockW,
    blockH: lines.length * lineHeightPx,
    lineHeightPx,
    fontPx,
    boxH: fontPx * 1.3 + layer.bg.paddingY * 2,
  };
}

/** X offset of a line's left edge relative to the block center. */
export function lineLeft(layout: TextBlockLayout, index: number, align: TextLayer["align"]): number {
  const lineW = layout.lineWidths[index] ?? 0;
  if (align === "left") return -layout.blockW / 2;
  if (align === "right") return layout.blockW / 2 - lineW;
  return -lineW / 2;
}

let sharedCanvas: HTMLCanvasElement | null = null;

/** Shared measuring context for the preview (client only). */
export function getMeasureCtx(): CanvasRenderingContext2D {
  if (!sharedCanvas) {
    sharedCanvas = document.createElement("canvas");
    sharedCanvas.width = 8;
    sharedCanvas.height = 8;
  }
  const ctx = sharedCanvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  return ctx;
}
