"use client";

import { useEffect, useState } from "react";
import { CANVAS_PRESETS, CANVAS_PRESET_IDS } from "@/lib/presets";
import { useEditor } from "@/lib/store";
import Stage from "@/components/Stage";
import LayersPanel from "@/components/LayersPanel";
import BackgroundPanel from "@/components/BackgroundPanel";
import ExportPanel from "@/components/ExportPanel";
import { CheckboxRow, PillButton, Section, SliderRow } from "@/components/ui";

function CanvasSection(): JSX.Element {
  const { project, setPreset } = useEditor();
  return (
    <Section title="캔버스 · 플랫폼">
      <select
        value={project.preset}
        onChange={(e) => setPreset(e.target.value as (typeof CANVAS_PRESET_IDS)[number])}
        className="w-full rounded border border-white/15 bg-black/40 px-2 py-1.5 text-[13px] text-white"
      >
        {CANVAS_PRESET_IDS.map((id) => (
          <option key={id} value={id}>
            {CANVAS_PRESETS[id].label}
          </option>
        ))}
      </select>
    </Section>
  );
}

function ScrimSection(): JSX.Element {
  const { project, setScrim } = useEditor();
  const scrim = project.scrim;
  return (
    <Section
      title="하단 어둡게"
      right={
        <button
          type="button"
          onClick={() => setScrim({ enabled: !scrim.enabled })}
          className={`rounded-pill px-2.5 py-0.5 text-[11px] ${scrim.enabled ? "bg-white text-black" : "border border-white/25 text-white/60"}`}
        >
          {scrim.enabled ? "켜짐" : "꺼짐"}
        </button>
      }
    >
      <SliderRow label="세기" value={Math.round(scrim.strength * 100)} min={0} max={100}
        onChange={(v) => setScrim({ strength: v / 100 })} display={`${Math.round(scrim.strength * 100)}%`} />
      <SliderRow label="높이" value={Math.round(scrim.height * 100)} min={0} max={100}
        onChange={(v) => setScrim({ height: v / 100 })} display={`${Math.round(scrim.height * 100)}%`} />
      <p className="mt-1 text-[10px] text-white/35">아래쪽 텍스트 가독성을 높이는 그라디언트입니다. 저장/렌더에 포함됩니다.</p>
    </Section>
  );
}

function GuidesSection(): JSX.Element {
  const { guides, setGuides } = useEditor();
  return (
    <Section title="가이드 (저장 시 제외)">
      <CheckboxRow label="안전 여백" checked={guides.safe} onChange={(on) => setGuides({ safe: on })} />
      <CheckboxRow label="중앙 십자선" checked={guides.center} onChange={(on) => setGuides({ center: on })} />
      <CheckboxRow label="3분할 격자" checked={guides.thirds} onChange={(on) => setGuides({ thirds: on })} />
    </Section>
  );
}

function TemplatesSection(): JSX.Element {
  const { templates, saveTemplate, applyTemplate, deleteTemplate, resetProject } = useEditor();
  const [name, setName] = useState("");
  return (
    <Section
      title="내 템플릿"
      right={
        <button type="button" onClick={resetProject} className="text-[11px] text-white/45 hover:text-white">
          기본값으로
        </button>
      }
    >
      <div className="flex gap-2">
        <input
          type="text"
          value={name}
          placeholder="템플릿 이름"
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[12px] text-white outline-none focus:border-accent"
        />
        <button
          type="button"
          onClick={() => {
            saveTemplate(name);
            setName("");
          }}
          className="shrink-0 rounded border border-white/20 px-3 py-1 text-[12px] text-white/80 hover:bg-white/10"
        >
          저장
        </button>
      </div>
      {templates.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1">
          {templates.map((tpl, i) => (
            <li key={`${tpl.savedAt}-${i}`} className="flex items-center justify-between rounded bg-white/[0.04] px-2 py-1">
              <button
                type="button"
                onClick={() => applyTemplate(i)}
                className="min-w-0 flex-1 truncate text-left text-[12px] text-white/80 hover:text-white"
                title="클릭하여 적용"
              >
                {tpl.name}
              </button>
              <button
                type="button"
                onClick={() => deleteTemplate(i)}
                className="ml-2 text-[11px] text-white/40 hover:text-red-400"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[11px] text-white/35">현재 구성을 템플릿으로 저장해 두고 재사용하세요.</p>
      )}
    </Section>
  );
}

export default function Editor(): JSX.Element {
  const loadPersisted = useEditor((s) => s.loadPersisted);
  useEffect(() => {
    loadPersisted();
  }, [loadPersisted]);

  return (
    <div className="flex h-screen flex-col bg-black">
      {/* glass nav (DESIGN.md) */}
      <header className="z-50 flex h-12 shrink-0 items-center justify-between border-b border-white/10 bg-black/80 px-4 backdrop-blur-xl backdrop-saturate-150">
        <div className="flex items-center gap-3">
          <span className="flex h-6 w-6 items-center justify-center rounded bg-white text-[13px] font-bold text-black">F</span>
          <h1 className="text-[13px] font-semibold tracking-tight text-white">피드 캔버스 스튜디오</h1>
          <span className="text-[11px] text-white/40">사진·영상 · 9:16 / 4:5 · 텍스트 오버레이</span>
        </div>
        <a
          className="text-[11px] text-link-dark hover:underline"
          href="https://www.instagram.com"
          target="_blank"
          rel="noreferrer"
        >
          Instagram ↗
        </a>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* stage */}
        <main className="relative min-w-0 flex-1 bg-[#0a0a0b]">
          <Stage />
        </main>

        {/* control panel */}
        <aside className="panel-scroll w-[380px] shrink-0 overflow-y-auto border-l border-white/10 bg-[#111112]">
          <CanvasSection />
          <BackgroundPanel />
          <LayersPanel />
          <ScrimSection />
          <GuidesSection />
          <TemplatesSection />
          <ExportPanel />
          <footer className="px-4 py-4 text-[10px] leading-relaxed text-white/30">
            렌더 파이프라인: 클라이언트 오버레이 평면화 → 단일 패스 ffmpeg(크롭→스케일→오버레이) → 하드웨어 인코더 자동
            감지(videotoolbox/nvenc/qsv) → libx264 폴백. 오디오는 재인코딩 없이 복사됩니다.
          </footer>
        </aside>
      </div>
    </div>
  );
}
