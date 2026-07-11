"use client";

import { useEffect, useRef, useState } from "react";
import { importUrl, listMedia, uploadFile } from "@/lib/api";
import { useEditor } from "@/lib/store";
import type { MediaAsset } from "@/lib/schemas";
import { ColorRow, SegButtons, Section, SliderRow } from "@/components/ui";

/** Background media: file upload OR URL import, fit / zoom / pan controls. */

export default function BackgroundPanel(): JSX.Element {
  const { project, assets, setBackground, addAsset, setAssets } = useEditor();
  const bg = project.background;
  const asset = bg.assetId ? assets[bg.assetId] : undefined;

  const [tab, setTab] = useState<"file" | "url">("file");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [library, setLibrary] = useState<MediaAsset[]>([]);

  // Load the server-side media library once (assets survive reloads).
  useEffect(() => {
    listMedia()
      .then((list) => {
        setLibrary(list);
        setAssets(list);
      })
      .catch(() => undefined);
  }, [setAssets]);

  const applyAsset = (a: MediaAsset) => {
    addAsset(a);
    setLibrary((prev) => [a, ...prev.filter((x) => x.id !== a.id)]);
    setBackground({ assetId: a.id, zoom: 1, offsetX: 0, offsetY: 0 });
  };

  const onFile = async (file: File) => {
    setBusy("파일 업로드 중…");
    setError(null);
    setProgress(0);
    try {
      const uploaded = await uploadFile(file, setProgress);
      applyAsset(uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "업로드 실패");
    } finally {
      setBusy(null);
    }
  };

  const onImportUrl = async () => {
    if (!url.trim()) return;
    setBusy("링크에서 가져오는 중…");
    setError(null);
    try {
      const imported = await importUrl(url.trim());
      applyAsset(imported);
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "가져오기 실패");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      title="배경 (사진·영상)"
      right={
        asset ? (
          <button
            type="button"
            onClick={() => setBackground({ assetId: null })}
            className="text-[11px] text-white/45 hover:text-white"
          >
            제거
          </button>
        ) : undefined
      }
    >
      <SegButtons
        size="md"
        value={tab}
        onChange={setTab}
        options={[
          { value: "file", label: "파일 업로드" },
          { value: "url", label: "링크(URL)" },
        ]}
      />

      {tab === "file" ? (
        <div
          className="mt-2 flex h-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-white/25 text-[12px] text-white/55 hover:border-white/50 hover:text-white/80"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) void onFile(file);
          }}
        >
          {busy ? (
            <span>
              {busy} {progress > 0 && progress < 1 ? `${Math.round(progress * 100)}%` : ""}
            </span>
          ) : (
            <>
              <span>클릭 또는 드래그로 업로드</span>
              <span className="mt-0.5 text-[10px] text-white/35">영상 mp4/mov/webm · 이미지 jpg/png/webp</span>
            </>
          )}
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <input
            type="url"
            value={url}
            placeholder="https://… (mp4/jpg 직접 링크, yt-dlp 설치 시 페이지 링크)"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void onImportUrl();
            }}
            className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1.5 text-[12px] text-white outline-none focus:border-accent"
          />
          <button
            type="button"
            disabled={!!busy || !url.trim()}
            onClick={() => void onImportUrl()}
            className="shrink-0 rounded bg-accent px-3 py-1.5 text-[12px] text-white hover:brightness-110 disabled:opacity-40"
          >
            {busy ? "가져오는 중…" : "가져오기"}
          </button>
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void onFile(file);
          e.target.value = "";
        }}
      />

      {error ? <p className="mt-2 text-[11px] text-red-400">{error}</p> : null}

      {asset ? (
        <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-2 text-[11px] text-white/60">
          <div className="truncate font-medium text-white/85">{asset.fileName}</div>
          <div className="mt-0.5">
            {asset.kind === "video" ? "영상" : "이미지"} · {asset.width}×{asset.height}
            {asset.duration ? ` · ${asset.duration.toFixed(1)}초` : ""}
            {asset.fps ? ` · ${Math.round(asset.fps)}fps` : ""}
          </div>
        </div>
      ) : null}

      <div className="mt-3">
        <div className="mb-1 text-[11px] text-white/55">채우기 방식</div>
        <SegButtons
          value={bg.fit}
          onChange={(fit) => setBackground({ fit })}
          options={[
            { value: "cover", label: "꽉 채움", title: "잘라서 캔버스를 가득 채움" },
            { value: "contain-blur", label: "블러 배경", title: "원본 전체 + 블러 배경" },
            { value: "contain-color", label: "단색 배경", title: "원본 전체 + 단색 배경" },
          ]}
        />
      </div>

      {bg.fit === "cover" ? (
        <div className="mt-2">
          <SliderRow label="확대" value={Math.round(bg.zoom * 100)} min={100} max={300} step={5}
            onChange={(v) => setBackground({ zoom: v / 100 })} display={`${Math.round(bg.zoom * 100)}%`} />
          <SliderRow label="가로 이동" value={Math.round(bg.offsetX * 100)} min={-100} max={100}
            onChange={(v) => setBackground({ offsetX: v / 100 })} display={`${Math.round(bg.offsetX * 100)}`} />
          <SliderRow label="세로 이동" value={Math.round(bg.offsetY * 100)} min={-100} max={100}
            onChange={(v) => setBackground({ offsetY: v / 100 })} display={`${Math.round(bg.offsetY * 100)}`} />
        </div>
      ) : null}

      <div className="mt-1">
        <ColorRow label="배경색" color={bg.color} onColor={(hex) => setBackground({ color: hex })} />
      </div>

      {library.length > 0 ? (
        <div className="mt-3">
          <div className="mb-1.5 text-[11px] text-white/55">최근 미디어</div>
          <div className="grid grid-cols-4 gap-1.5">
            {library.slice(0, 8).map((a) => (
              <button
                key={a.id}
                type="button"
                title={a.fileName}
                onClick={() => applyAsset(a)}
                className={`relative aspect-square overflow-hidden rounded border ${
                  bg.assetId === a.id ? "border-accent" : "border-white/10 hover:border-white/40"
                } bg-black/60`}
              >
                {a.kind === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <video src={a.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                )}
                <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] text-white/80">
                  {a.kind === "video" ? "영상" : "사진"}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </Section>
  );
}
