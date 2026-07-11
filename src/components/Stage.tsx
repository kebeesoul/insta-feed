"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getFont, nearestWeight } from "@/lib/fonts";
import { coverElementStyle, containBox, clamp } from "@/lib/geometry";
import { getPreset, SAFE_MARGIN_BOTTOM, SAFE_MARGIN_TOP, SAFE_MARGIN_X } from "@/lib/presets";
import { hexToRgba } from "@/lib/exporter";
import { getMeasureCtx, layoutTextBlock, lineLeft } from "@/lib/textlayout";
import { useEditor } from "@/lib/store";
import type { ImageLayer, MediaAsset, TextLayer } from "@/lib/schemas";

/**
 * WYSIWYG stage. All numbers are computed in canvas space (1080-wide) using
 * the same layout/geometry code as the exporter, then multiplied by the
 * preview scale — so the preview, the saved PNG and the rendered MP4 match.
 */

const SNAP_THRESHOLD = 10; // canvas px

interface SnapLines {
  v: number[];
  h: number[];
}

/** Re-render when fonts finish loading so text measurements are correct. */
function useFontTick(): number {
  const [tick, setTick] = useState(0);
  const { project } = useEditor();
  useEffect(() => {
    let alive = true;
    const specs = project.layers
      .filter((l): l is TextLayer => l.type === "text")
      .map((l) => {
        const font = getFont(l.fontId);
        return `${nearestWeight(font, l.weight)} 16px "${font.family}"`;
      });
    Promise.all(specs.map((s) => document.fonts.load(s, "가나다ABC").catch(() => undefined))).then(() => {
      if (alive) setTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
  }, [project.layers]);
  return tick;
}

function TextBlockView({ layer, scale }: { layer: TextLayer; scale: number }): JSX.Element {
  useFontTick();
  const layout = useMemo(() => {
    try {
      return layoutTextBlock(getMeasureCtx(), layer);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, scale, typeof document !== "undefined" && document.fonts?.status]);

  if (!layout) return <span />;
  const font = getFont(layer.fontId);
  const weight = nearestWeight(font, layer.weight);

  const shadowCss = layer.shadow.enabled
    ? `${layer.shadow.offsetX * scale}px ${layer.shadow.offsetY * scale}px ${layer.shadow.blur * scale}px ${hexToRgba(layer.shadow.color, 1)}`
    : "none";

  return (
    <div style={{ width: layout.blockW * scale, opacity: layer.opacity }}>
      {layout.lines.map((line, i) => {
        const empty = line.trim().length === 0;
        const justify =
          layer.align === "left" ? "flex-start" : layer.align === "right" ? "flex-end" : "center";
        const textStyle: React.CSSProperties = {
          fontFamily: `"${font.family}"`,
          fontWeight: weight,
          fontSize: layout.fontPx * scale,
          letterSpacing: layer.letterSpacing * scale,
          lineHeight: 1,
          whiteSpace: "pre",
          color: layer.color,
        };
        return (
          <div
            key={i}
            style={{
              display: "flex",
              justifyContent: justify,
              alignItems: "center",
              height: layout.lineHeightPx * scale,
            }}
          >
            {empty ? null : (
              <span
                style={{
                  position: "relative",
                  display: "inline-flex",
                  alignItems: "center",
                  height: layout.boxH * scale,
                  padding: `0 ${layer.bg.enabled ? layer.bg.paddingX * scale : 0}px`,
                  borderRadius: layer.bg.radius * scale,
                  backgroundColor: layer.bg.enabled ? hexToRgba(layer.bg.color, layer.bg.opacity) : "transparent",
                }}
              >
                {layer.stroke.enabled && layer.stroke.width > 0 ? (
                  <span
                    aria-hidden
                    style={{
                      ...textStyle,
                      position: "absolute",
                      WebkitTextStroke: `${layer.stroke.width * 2 * scale}px ${layer.stroke.color}`,
                      textShadow: shadowCss,
                    }}
                  >
                    {line}
                  </span>
                ) : null}
                <span
                  style={{
                    ...textStyle,
                    position: "relative",
                    textShadow: layer.stroke.enabled ? "none" : shadowCss,
                  }}
                >
                  {line}
                </span>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ImageBlockView({
  layer,
  asset,
  scale,
}: {
  layer: ImageLayer;
  asset: MediaAsset | undefined;
  scale: number;
}): JSX.Element {
  const w = layer.width * scale;
  if (!asset) {
    return (
      <div
        className="flex items-center justify-center rounded border border-dashed border-white/40 bg-white/10 text-[10px] text-white/60"
        style={{ width: w, height: w * 0.6 }}
      >
        이미지 없음
      </div>
    );
  }
  const h = (layer.width * asset.height) / asset.width;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={asset.url}
      alt={asset.fileName}
      draggable={false}
      style={{ width: w, height: h * scale, opacity: layer.opacity, maxWidth: "none" }}
    />
  );
}

function BackgroundView({ scale }: { scale: number }): JSX.Element | null {
  const { project, assets } = useEditor();
  const bg = project.background;
  const preset = getPreset(project.preset);
  const asset = bg.assetId ? assets[bg.assetId] : undefined;
  if (!asset) return null;

  const boxW = preset.width * scale;
  const boxH = preset.height * scale;

  const media = (style: React.CSSProperties, blurred = false) => {
    const common: React.CSSProperties = {
      position: "absolute",
      ...style,
      ...(blurred ? { filter: `blur(${Math.max(4, 12 * 4 * scale)}px) brightness(0.85)` } : null),
    };
    return asset.kind === "video" ? (
      <video
        key={`${asset.id}-${blurred ? "blur" : "main"}`}
        src={asset.url}
        muted
        loop
        autoPlay
        playsInline
        style={common}
      />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={asset.url} alt="" draggable={false} style={{ ...common, maxWidth: "none" }} />
    );
  };

  if (bg.fit === "cover") {
    const s = coverElementStyle(asset.width, asset.height, boxW, boxH, bg);
    return media({ width: s.width, height: s.height, left: s.left, top: s.top });
  }

  const box = containBox(asset.width, asset.height, boxW, boxH);
  const fg = media({ width: box.w, height: box.h, left: box.x, top: box.y });
  if (bg.fit === "contain-color") return fg;

  const blurStyle = coverElementStyle(asset.width, asset.height, boxW, boxH, {
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
  });
  return (
    <>
      {media({ width: blurStyle.width, height: blurStyle.height, left: blurStyle.left, top: blurStyle.top }, true)}
      {fg}
    </>
  );
}

export default function Stage(): JSX.Element {
  const { project, assets, selectedId, guides, select, updateLayer, duplicateLayer, removeLayer } = useEditor();
  const preset = getPreset(project.preset);
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  const [snapLines, setSnapLines] = useState<SnapLines>({ v: [], h: [] });
  const dragRef = useRef<{ id: string; startX: number; startY: number; layerX: number; layerY: number } | null>(null);

  // Fit the stage to the available area.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const compute = () => {
      const rect = el.getBoundingClientRect();
      const s = Math.min((rect.width - 48) / preset.width, (rect.height - 48) / preset.height);
      setScale(Math.max(0.05, Math.min(s, 1)));
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(el);
    return () => observer.disconnect();
  }, [preset.width, preset.height]);

  const W = preset.width;
  const H = preset.height;

  const snapTargetsV = useMemo(
    () => [W / 2, W / 3, (2 * W) / 3, SAFE_MARGIN_X, W - SAFE_MARGIN_X],
    [W],
  );
  const snapTargetsH = useMemo(
    () => [H / 2, H / 3, (2 * H) / 3, SAFE_MARGIN_TOP, H - SAFE_MARGIN_BOTTOM],
    [H],
  );

  const onLayerPointerDown = useCallback(
    (e: React.PointerEvent, id: string) => {
      const layer = project.layers.find((l) => l.id === id);
      if (!layer) return;
      select(id);
      dragRef.current = { id, startX: e.clientX, startY: e.clientY, layerX: layer.x, layerY: layer.y };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      e.preventDefault();
    },
    [project.layers, select],
  );

  const onLayerPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      let x = drag.layerX + (e.clientX - drag.startX) / scale;
      let y = drag.layerY + (e.clientY - drag.startY) / scale;

      const active: SnapLines = { v: [], h: [] };
      if (!e.altKey) {
        for (const t of snapTargetsV) {
          if (Math.abs(x - t) < SNAP_THRESHOLD) {
            x = t;
            active.v.push(t);
            break;
          }
        }
        for (const t of snapTargetsH) {
          if (Math.abs(y - t) < SNAP_THRESHOLD) {
            y = t;
            active.h.push(t);
            break;
          }
        }
      }
      setSnapLines(active);
      updateLayer(drag.id, { x: clamp(Math.round(x), -W, 2 * W), y: clamp(Math.round(y), -H, 2 * H) });
    },
    [scale, snapTargetsV, snapTargetsH, updateLayer, W, H],
  );

  const onLayerPointerUp = useCallback(() => {
    dragRef.current = null;
    setSnapLines({ v: [], h: [] });
  }, []);

  // Keyboard: delete / nudge / duplicate — ignored while typing in inputs.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (!selectedId) return;
      const layer = project.layers.find((l) => l.id === selectedId);
      if (!layer) return;
      const step = e.shiftKey ? 10 : 2;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeLayer(selectedId);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        updateLayer(selectedId, { x: layer.x - step });
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        updateLayer(selectedId, { x: layer.x + step });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        updateLayer(selectedId, { y: layer.y - step });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        updateLayer(selectedId, { y: layer.y + step });
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateLayer(selectedId);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedId, project.layers, removeLayer, updateLayer, duplicateLayer]);

  const scrim = project.scrim;

  return (
    <div ref={containerRef} className="relative flex h-full min-h-0 flex-1 items-center justify-center overflow-hidden">
      <div className="absolute left-1/2 top-3 -translate-x-1/2 text-[10px] tracking-[0.2em] text-white/35">
        INSTAGRAM {preset.short === "9:16" ? "스토리·릴스" : "피드"} {preset.short} · {preset.width} × {preset.height}
      </div>
      <div
        className="relative overflow-hidden shadow-card"
        style={{ width: W * scale, height: H * scale, backgroundColor: project.background.color }}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) select(null);
        }}
      >
        <BackgroundView scale={scale} />

        {/* bottom scrim */}
        {scrim.enabled && scrim.strength > 0 ? (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0"
            style={{
              height: H * scrim.height * scale,
              background: `linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,${scrim.strength}))`,
            }}
          />
        ) : null}

        {/* layers */}
        {project.layers.map((layer) => {
          const selected = layer.id === selectedId;
          return (
            <div
              key={layer.id}
              role="button"
              tabIndex={-1}
              onPointerDown={(e) => onLayerPointerDown(e, layer.id)}
              onPointerMove={onLayerPointerMove}
              onPointerUp={onLayerPointerUp}
              className={`absolute cursor-move select-none ${selected ? "z-20" : "z-10"}`}
              style={{
                left: layer.x * scale,
                top: layer.y * scale,
                transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
              }}
            >
              <div className={selected ? "outline outline-1 outline-offset-4 outline-pink-500" : ""}>
                {layer.type === "text" ? (
                  <TextBlockView layer={layer} scale={scale} />
                ) : (
                  <ImageBlockView layer={layer} asset={assets[layer.assetId]} scale={scale} />
                )}
              </div>
            </div>
          );
        })}

        {/* static guides (never exported) */}
        {guides.thirds ? (
          <div className="pointer-events-none absolute inset-0 z-30">
            {[1, 2].map((i) => (
              <div key={`v${i}`} className="absolute h-full w-px bg-cyan-400/25" style={{ left: `${(i * 100) / 3}%` }} />
            ))}
            {[1, 2].map((i) => (
              <div key={`h${i}`} className="absolute w-full bg-cyan-400/25" style={{ top: `${(i * 100) / 3}%`, height: 1 }} />
            ))}
          </div>
        ) : null}
        {guides.center ? (
          <div className="pointer-events-none absolute inset-0 z-30">
            <div className="absolute left-1/2 h-full w-px bg-emerald-400/30" />
            <div className="absolute top-1/2 w-full bg-emerald-400/30" style={{ height: 1 }} />
          </div>
        ) : null}
        {guides.safe ? (
          <div
            className="pointer-events-none absolute z-30 border border-dashed border-amber-300/30"
            style={{
              left: SAFE_MARGIN_X * scale,
              right: SAFE_MARGIN_X * scale,
              top: SAFE_MARGIN_TOP * scale,
              bottom: SAFE_MARGIN_BOTTOM * scale,
            }}
          />
        ) : null}

        {/* active snap lines */}
        <div className="pointer-events-none absolute inset-0 z-40">
          {snapLines.v.map((x) => (
            <div key={`sv${x}`} className="absolute h-full w-px bg-pink-500" style={{ left: x * scale }} />
          ))}
          {snapLines.h.map((y) => (
            <div key={`sh${y}`} className="absolute w-full bg-pink-500" style={{ top: y * scale, height: 1 }} />
          ))}
        </div>
      </div>
    </div>
  );
}
