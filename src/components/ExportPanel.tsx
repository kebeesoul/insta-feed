"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getRenderJob, startRender } from "@/lib/api";
import { exportImageBlob, exportOverlayDataUrl } from "@/lib/exporter";
import { getPreset } from "@/lib/presets";
import { useEditor } from "@/lib/store";
import type { RenderJob, RenderMode } from "@/lib/schemas";
import { SegButtons, Section } from "@/components/ui";

/**
 * Export:
 *  - image background → PNG/JPG rendered instantly in the browser;
 *  - video background → overlay PNG is generated client-side and a single
 *    ffmpeg pass runs on the backend (progress polled).
 */

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export default function ExportPanel(): JSX.Element {
  const { project, assets } = useEditor();
  const bgAsset = project.background.assetId ? assets[project.background.assetId] : undefined;
  const isVideo = bgAsset?.kind === "video";
  const preset = getPreset(project.preset);

  const [scale, setScale] = useState<1 | 2>(1);
  const [mode, setMode] = useState<RenderMode>("fast");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<RenderJob | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const renderStartRef = useRef<number>(0);
  const [elapsed, setElapsed] = useState(0);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const saveImage = async (format: "png" | "jpg") => {
    setBusy(`${format.toUpperCase()} 저장 중…`);
    setError(null);
    try {
      const blob = await exportImageBlob(project, assets, format, scale);
      downloadBlob(blob, `insta-feed-${preset.short.replace(":", "x")}-${Date.now()}.${format}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장 실패");
    } finally {
      setBusy(null);
    }
  };

  const renderVideo = async () => {
    if (!bgAsset) return;
    setBusy("오버레이 생성 중…");
    setError(null);
    setJob(null);
    renderStartRef.current = Date.now();
    try {
      const overlayPng = await exportOverlayDataUrl(project, assets, scale);
      setBusy("렌더 시작 중…");
      const created = await startRender({
        assetId: bgAsset.id,
        preset: project.preset,
        scale,
        background: project.background,
        overlayPng,
        mode,
      });
      setJob(created);
      setBusy(null);
      stopPolling();
      pollRef.current = setInterval(async () => {
        try {
          const latest = await getRenderJob(created.id);
          setJob(latest);
          setElapsed((Date.now() - renderStartRef.current) / 1000);
          if (latest.status === "done" || latest.status === "error") stopPolling();
        } catch {
          /* transient poll failure — keep trying */
        }
      }, 700);
    } catch (err) {
      setError(err instanceof Error ? err.message : "렌더 실패");
      setBusy(null);
    }
  };

  const outW = preset.width * scale;
  const outH = preset.height * scale;

  return (
    <Section title="내보내기">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] text-white/55">해상도</span>
        <SegButtons
          value={String(scale) as "1" | "2"}
          onChange={(v) => setScale(Number(v) === 2 ? 2 : 1)}
          options={[
            { value: "1", label: `${preset.width}px` },
            { value: "2", label: `${preset.width * 2}px (2×)` },
          ]}
        />
      </div>

      {isVideo ? (
        <>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] text-white/55">렌더 모드</span>
            <SegButtons
              value={mode}
              onChange={setMode}
              options={[
                { value: "fast", label: "속도 우선", title: "하드웨어 인코더/veryfast, 시각적 무손실" },
                { value: "quality", label: "품질 우선", title: "libx264 crf16, 조금 느림" },
              ]}
            />
          </div>
          <button
            type="button"
            disabled={!!busy || job?.status === "processing" || job?.status === "queued"}
            onClick={() => void renderVideo()}
            className="w-full rounded-lg bg-accent py-2 text-[13px] font-medium text-white hover:brightness-110 disabled:opacity-40"
          >
            {busy ?? "MP4 렌더 시작"} ({outW}×{outH})
          </button>

          {job ? (
            <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-3">
              {job.status === "queued" || job.status === "processing" ? (
                <>
                  <div className="mb-1.5 flex justify-between text-[11px] text-white/60">
                    <span>{job.status === "queued" ? "대기 중…" : `렌더링 중 · ${job.encoder ?? ""}`}</span>
                    <span>
                      {Math.round(job.progress * 100)}% · {elapsed.toFixed(0)}s
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-accent transition-all"
                      style={{ width: `${Math.max(2, Math.round(job.progress * 100))}%` }}
                    />
                  </div>
                </>
              ) : job.status === "done" ? (
                <>
                  <div className="mb-2 text-[12px] text-emerald-400">
                    렌더 완료 · {job.encoder} ·{" "}
                    {job.finishedAt && job.startedAt ? `${((job.finishedAt - job.startedAt) / 1000).toFixed(1)}초` : ""}
                  </div>
                  {job.outputUrl ? (
                    <>
                      <video
                        src={`${job.outputUrl}?inline=1`}
                        controls
                        playsInline
                        className="mb-2 max-h-56 w-full rounded bg-black"
                      />
                      <a
                        href={job.outputUrl}
                        className="block w-full rounded-lg bg-white py-2 text-center text-[13px] font-medium text-black hover:bg-white/90"
                      >
                        MP4 다운로드
                      </a>
                    </>
                  ) : null}
                </>
              ) : (
                <div className="text-[11px] leading-relaxed text-red-400">렌더 실패: {job.error}</div>
              )}
            </div>
          ) : null}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void saveImage("png")}
            className="rounded-lg bg-white py-2 text-[13px] font-medium text-black hover:bg-white/90 disabled:opacity-40"
          >
            PNG 저장
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void saveImage("jpg")}
            className="rounded-lg border border-white/25 py-2 text-[13px] text-white hover:bg-white/10 disabled:opacity-40"
          >
            JPG 저장
          </button>
        </div>
      )}

      {error ? <p className="mt-2 text-[11px] text-red-400">{error}</p> : null}
      <p className="mt-2 text-[10px] leading-relaxed text-white/35">
        {isVideo
          ? "영상 배경은 서버에서 단일 패스 ffmpeg로 렌더됩니다. 텍스트·스티커는 미리 평면화된 오버레이로 합성되어 프레임별 연산이 없고, 오디오는 재인코딩 없이 복사됩니다."
          : "사진은 브라우저에서 즉시 저장됩니다 — 서버 왕복이 없습니다. 가이드선은 저장 시 제외됩니다."}
      </p>
    </Section>
  );
}
