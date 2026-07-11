"use client";

import { useRef, useState } from "react";
import { FONTS, getFont, WEIGHT_LABELS } from "@/lib/fonts";
import { useEditor } from "@/lib/store";
import { uploadFile } from "@/lib/api";
import type { ImageLayer, Layer, TextLayer } from "@/lib/schemas";
import { ColorRow, IconButton, SegButtons, Section, SliderRow } from "@/components/ui";

/** Layer cards — mirrors the reference panel layout. */

function LayerHeader({ layer, title }: { layer: Layer; title: string }): JSX.Element {
  const { moveLayer, duplicateLayer, removeLayer } = useEditor();
  return (
    <div className="mb-2 flex items-center justify-between">
      <span className="max-w-[150px] truncate text-[12px] font-medium text-white/85">{title}</span>
      <div className="flex items-center gap-0.5">
        <IconButton title="위로" onClick={() => moveLayer(layer.id, 1)}>▲</IconButton>
        <IconButton title="아래로" onClick={() => moveLayer(layer.id, -1)}>▼</IconButton>
        <IconButton title="복제 (Ctrl+D)" onClick={() => duplicateLayer(layer.id)}>⧉</IconButton>
        <IconButton title="삭제 (Delete)" onClick={() => removeLayer(layer.id)}>✕</IconButton>
      </div>
    </div>
  );
}

function TextLayerCard({ layer }: { layer: TextLayer }): JSX.Element {
  const { selectedId, select, updateTextLayer } = useEditor();
  const font = getFont(layer.fontId);
  const selected = selectedId === layer.id;

  return (
    <div
      className={`rounded-lg border p-3 transition ${selected ? "border-white/60 bg-white/[0.06]" : "border-white/10 bg-white/[0.02] hover:border-white/25"}`}
      onPointerDown={() => select(layer.id)}
    >
      <LayerHeader layer={layer} title={layer.text.split("\n")[0] || "텍스트"} />

      <textarea
        value={layer.text}
        rows={Math.min(4, Math.max(1, layer.text.split("\n").length))}
        onChange={(e) => updateTextLayer(layer.id, { text: e.target.value })}
        data-layer-text={layer.id}
        className="mb-2 w-full resize-y rounded border border-white/15 bg-black/40 px-2 py-1.5 text-[13px] text-white outline-none focus:border-accent"
      />

      <div className="mb-2 flex gap-2">
        <select
          value={layer.fontId}
          onChange={(e) => {
            const nextFont = getFont(e.target.value);
            updateTextLayer(layer.id, {
              fontId: nextFont.id,
              weight: nextFont.weights.includes(layer.weight) ? layer.weight : nextFont.defaultWeight,
            });
          }}
          className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[12px] text-white"
        >
          {FONTS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          value={layer.weight}
          onChange={(e) => updateTextLayer(layer.id, { weight: Number(e.target.value) })}
          disabled={font.weights.length <= 1}
          className="w-[110px] shrink-0 rounded border border-white/15 bg-black/40 px-2 py-1 text-[12px] text-white disabled:opacity-40"
        >
          {font.weights.map((w) => (
            <option key={w} value={w}>
              {WEIGHT_LABELS[w] ?? w}
            </option>
          ))}
        </select>
      </div>

      <SliderRow label="크기" value={layer.size} min={12} max={240}
        onChange={(v) => updateTextLayer(layer.id, { size: v })} display={`${layer.size}px`} />
      <SliderRow label="투명도" value={Math.round(layer.opacity * 100)} min={0} max={100}
        onChange={(v) => updateTextLayer(layer.id, { opacity: v / 100 })} display={`${Math.round(layer.opacity * 100)}%`} />
      <SliderRow label="너비" value={layer.maxWidth} min={0} max={1080} step={10}
        onChange={(v) => updateTextLayer(layer.id, { maxWidth: v })} display={layer.maxWidth === 0 ? "자동" : `${layer.maxWidth}px`} />
      <SliderRow label="자간" value={layer.letterSpacing} min={-10} max={40}
        onChange={(v) => updateTextLayer(layer.id, { letterSpacing: v })} display={`${layer.letterSpacing}`} />
      <SliderRow label="행간" value={Math.round(layer.lineHeight * 100)} min={90} max={220} step={5}
        onChange={(v) => updateTextLayer(layer.id, { lineHeight: v / 100 })} display={`${(layer.lineHeight).toFixed(2)}`} />
      <SliderRow label="회전" value={layer.rotation} min={-45} max={45}
        onChange={(v) => updateTextLayer(layer.id, { rotation: v })} display={`${layer.rotation}°`} />

      <div className="mt-1">
        <ColorRow label="색" color={layer.color} onColor={(hex) => updateTextLayer(layer.id, { color: hex })} />
        <ColorRow
          label="배경"
          enabled={layer.bg.enabled}
          onToggle={(on) => updateTextLayer(layer.id, { bg: { ...layer.bg, enabled: on } })}
          color={layer.bg.color}
          onColor={(hex) => updateTextLayer(layer.id, { bg: { ...layer.bg, color: hex } })}
        >
          {layer.bg.enabled ? (
            <input
              type="range" min={0} max={100} value={Math.round(layer.bg.opacity * 100)}
              onChange={(e) => updateTextLayer(layer.id, { bg: { ...layer.bg, opacity: Number(e.target.value) / 100 } })}
              className="min-w-0 flex-1" title="배경 불투명도"
            />
          ) : null}
        </ColorRow>
        <ColorRow
          label="외곽선"
          enabled={layer.stroke.enabled}
          onToggle={(on) => updateTextLayer(layer.id, { stroke: { ...layer.stroke, enabled: on } })}
          color={layer.stroke.color}
          onColor={(hex) => updateTextLayer(layer.id, { stroke: { ...layer.stroke, color: hex } })}
        >
          {layer.stroke.enabled ? (
            <input
              type="range" min={1} max={24} value={layer.stroke.width}
              onChange={(e) => updateTextLayer(layer.id, { stroke: { ...layer.stroke, width: Number(e.target.value) } })}
              className="min-w-0 flex-1" title="외곽선 두께"
            />
          ) : null}
        </ColorRow>
        <ColorRow
          label="그림자"
          enabled={layer.shadow.enabled}
          onToggle={(on) => updateTextLayer(layer.id, { shadow: { ...layer.shadow, enabled: on } })}
          color={layer.shadow.color}
          onColor={(hex) => updateTextLayer(layer.id, { shadow: { ...layer.shadow, color: hex } })}
        >
          {layer.shadow.enabled ? (
            <input
              type="range" min={0} max={80} value={layer.shadow.blur}
              onChange={(e) => updateTextLayer(layer.id, { shadow: { ...layer.shadow, blur: Number(e.target.value) } })}
              className="min-w-0 flex-1" title="그림자 블러"
            />
          ) : null}
        </ColorRow>
      </div>

      <div className="mt-2 flex justify-end">
        <SegButtons
          value={layer.align}
          onChange={(align) => updateTextLayer(layer.id, { align })}
          options={[
            { value: "left", label: "⋮≡", title: "왼쪽 정렬" },
            { value: "center", label: "≡", title: "가운데 정렬" },
            { value: "right", label: "≡⋮", title: "오른쪽 정렬" },
          ]}
        />
      </div>
    </div>
  );
}

function ImageLayerCard({ layer }: { layer: ImageLayer }): JSX.Element {
  const { selectedId, select, updateLayer, assets, addAsset } = useEditor();
  const selected = selectedId === layer.id;
  const asset = assets[layer.assetId];
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const replace = async (file: File) => {
    setBusy(true);
    try {
      const uploaded = await uploadFile(file);
      addAsset(uploaded);
      updateLayer(layer.id, { assetId: uploaded.id });
    } catch (err) {
      alert(err instanceof Error ? err.message : "업로드 실패");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`rounded-lg border p-3 transition ${selected ? "border-white/60 bg-white/[0.06]" : "border-white/10 bg-white/[0.02] hover:border-white/25"}`}
      onPointerDown={() => select(layer.id)}
    >
      <LayerHeader layer={layer} title={`이미지 · ${asset?.fileName ?? "없음"}`} />
      <div className="mb-2 flex h-20 items-center justify-center overflow-hidden rounded bg-black/50">
        {asset ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset.url} alt={asset.fileName} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-[11px] text-white/40">이미지 없음</span>
        )}
      </div>
      <SliderRow label="크기" value={layer.width} min={40} max={2160} step={10}
        onChange={(v) => updateLayer(layer.id, { width: v })} display={`${layer.width}px`} />
      <SliderRow label="투명도" value={Math.round(layer.opacity * 100)} min={0} max={100}
        onChange={(v) => updateLayer(layer.id, { opacity: v / 100 })} display={`${Math.round(layer.opacity * 100)}%`} />
      <SliderRow label="회전" value={layer.rotation} min={-180} max={180}
        onChange={(v) => updateLayer(layer.id, { rotation: v })} display={`${layer.rotation}°`} />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void replace(file);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        className="mt-1 w-full rounded border border-white/20 py-1 text-[12px] text-white/70 hover:bg-white/10 disabled:opacity-40"
      >
        {busy ? "업로드 중…" : "이미지 교체…"}
      </button>
    </div>
  );
}

export default function LayersPanel(): JSX.Element {
  const { project, addTextLayer, addImageLayer, addAsset } = useEditor();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const addImage = async (file: File) => {
    setBusy(true);
    try {
      const uploaded = await uploadFile(file);
      addAsset(uploaded);
      addImageLayer(uploaded.id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "업로드 실패");
    } finally {
      setBusy(false);
    }
  };

  // Layers render top-most last in the project; show top-most first in the panel.
  const reversed = [...project.layers].reverse();

  return (
    <Section title="레이어">
      <div className="flex flex-col gap-2.5">
        {reversed.map((layer) =>
          layer.type === "text" ? (
            <TextLayerCard key={layer.id} layer={layer} />
          ) : (
            <ImageLayerCard key={layer.id} layer={layer} />
          ),
        )}
        {project.layers.length === 0 ? (
          <p className="py-2 text-center text-[12px] text-white/40">레이어가 없습니다</p>
        ) : null}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void addImage(file);
          e.target.value = "";
        }}
      />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={addTextLayer}
          className="rounded border border-white/20 py-1.5 text-[12px] text-white/80 hover:bg-white/10"
        >
          + 텍스트
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="rounded border border-white/20 py-1.5 text-[12px] text-white/80 hover:bg-white/10 disabled:opacity-40"
        >
          {busy ? "업로드 중…" : "+ 이미지"}
        </button>
      </div>

      <p className="mt-3 text-[10px] leading-relaxed text-white/35">
        캔버스에서 레이어를 드래그해 위치를 옮길 수 있습니다. 방향키로 미세 이동(Shift = 10px),{" "}
        <kbd className="rounded bg-white/10 px-1">Ctrl+D</kbd> 복제, <kbd className="rounded bg-white/10 px-1">Delete</kbd> 삭제.
        Alt를 누른 채 드래그하면 스냅이 꺼집니다.
      </p>
    </Section>
  );
}
