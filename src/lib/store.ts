"use client";

import { create } from "zustand";
import { newId } from "@/lib/id";
import { getPreset, type CanvasPresetId } from "@/lib/presets";
import { projectSchema, type Background, type Layer, type MediaAsset, type Project, type Scrim, type TextLayer } from "@/lib/schemas";
import { defaultProject, defaultTextLayer } from "@/lib/templates";

/** Editor state — a single Project document plus UI state. */

export interface GuideToggles {
  safe: boolean;
  center: boolean;
  thirds: boolean;
}

export interface SavedTemplate {
  name: string;
  savedAt: number;
  project: Project;
}

const PROJECT_KEY = "insta-feed:project:v1";
const TEMPLATES_KEY = "insta-feed:templates:v1";

interface EditorState {
  project: Project;
  assets: Record<string, MediaAsset>;
  selectedId: string | null;
  guides: GuideToggles;
  templates: SavedTemplate[];

  setPreset: (preset: CanvasPresetId) => void;
  setBackground: (patch: Partial<Background>) => void;
  setScrim: (patch: Partial<Scrim>) => void;
  addAsset: (asset: MediaAsset) => void;
  setAssets: (assets: MediaAsset[]) => void;
  removeAsset: (id: string) => void;

  select: (id: string | null) => void;
  addTextLayer: () => void;
  addImageLayer: (assetId: string) => void;
  updateLayer: (id: string, patch: Partial<Layer>) => void;
  updateTextLayer: (id: string, patch: Partial<TextLayer>) => void;
  moveLayer: (id: string, dir: -1 | 1) => void;
  duplicateLayer: (id: string) => void;
  removeLayer: (id: string) => void;

  setGuides: (patch: Partial<GuideToggles>) => void;
  saveTemplate: (name: string) => void;
  applyTemplate: (index: number) => void;
  deleteTemplate: (index: number) => void;
  resetProject: () => void;
  loadPersisted: () => void;
}

function persistProject(project: Project): void {
  try {
    localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
  } catch {
    /* storage full/unavailable — autosave is best-effort */
  }
}

function loadTemplates(): SavedTemplate[] {
  try {
    const raw = localStorage.getItem(TEMPLATES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as SavedTemplate[];
    return list.filter((t) => projectSchema.safeParse(t.project).success);
  } catch {
    return [];
  }
}

function persistTemplates(templates: SavedTemplate[]): void {
  try {
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templates));
  } catch {
    /* best-effort */
  }
}

export const useEditor = create<EditorState>((set, get) => {
  const patchProject = (fn: (p: Project) => Project) => {
    const next = fn(get().project);
    set({ project: next });
    persistProject(next);
  };

  return {
    project: defaultProject(),
    assets: {},
    selectedId: null,
    guides: { safe: true, center: true, thirds: true },
    templates: [],

    setPreset: (preset) =>
      patchProject((p) => {
        const from = getPreset(p.preset);
        const to = getPreset(preset);
        if (from.id === to.id) return p;
        const scaleY = to.height / from.height;
        return {
          ...p,
          preset,
          layers: p.layers.map((l) => ({ ...l, y: Math.round(l.y * scaleY) })),
        };
      }),

    setBackground: (patch) => patchProject((p) => ({ ...p, background: { ...p.background, ...patch } })),
    setScrim: (patch) => patchProject((p) => ({ ...p, scrim: { ...p.scrim, ...patch } })),

    addAsset: (asset) => set((s) => ({ assets: { ...s.assets, [asset.id]: asset } })),
    setAssets: (assets) =>
      set(() => ({ assets: Object.fromEntries(assets.map((a) => [a.id, a])) })),
    removeAsset: (id) =>
      set((s) => {
        const next = { ...s.assets };
        delete next[id];
        return { assets: next };
      }),

    select: (id) => set({ selectedId: id }),

    addTextLayer: () => {
      const { width, height } = getPreset(get().project.preset);
      const layer = defaultTextLayer(width, height);
      patchProject((p) => ({ ...p, layers: [...p.layers, layer] }));
      set({ selectedId: layer.id });
    },

    addImageLayer: (assetId) => {
      const { width, height } = getPreset(get().project.preset);
      const layer: Layer = {
        id: newId("img"),
        type: "image",
        assetId,
        x: width / 2,
        y: height / 2,
        rotation: 0,
        opacity: 1,
        width: Math.round(width * 0.4),
      };
      patchProject((p) => ({ ...p, layers: [...p.layers, layer] }));
      set({ selectedId: layer.id });
    },

    updateLayer: (id, patch) =>
      patchProject((p) => ({
        ...p,
        layers: p.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
      })),

    updateTextLayer: (id, patch) =>
      patchProject((p) => ({
        ...p,
        layers: p.layers.map((l) => (l.id === id && l.type === "text" ? { ...l, ...patch } : l)),
      })),

    moveLayer: (id, dir) =>
      patchProject((p) => {
        const idx = p.layers.findIndex((l) => l.id === id);
        const target = idx + dir;
        if (idx < 0 || target < 0 || target >= p.layers.length) return p;
        const layers = [...p.layers];
        const [layer] = layers.splice(idx, 1);
        if (!layer) return p;
        layers.splice(target, 0, layer);
        return { ...p, layers };
      }),

    duplicateLayer: (id) => {
      let newLayerId: string | null = null;
      patchProject((p) => {
        const layer = p.layers.find((l) => l.id === id);
        if (!layer) return p;
        const copy = { ...layer, id: newId(layer.type === "text" ? "txt" : "img"), x: layer.x + 40, y: layer.y + 40 };
        newLayerId = copy.id;
        return { ...p, layers: [...p.layers, copy] };
      });
      if (newLayerId) set({ selectedId: newLayerId });
    },

    removeLayer: (id) => {
      patchProject((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== id) }));
      if (get().selectedId === id) set({ selectedId: null });
    },

    setGuides: (patch) => set((s) => ({ guides: { ...s.guides, ...patch } })),

    saveTemplate: (name) => {
      const templates = [
        { name: name.trim() || `템플릿 ${get().templates.length + 1}`, savedAt: Date.now(), project: get().project },
        ...get().templates,
      ].slice(0, 20);
      set({ templates });
      persistTemplates(templates);
    },

    applyTemplate: (index) => {
      const tpl = get().templates[index];
      if (!tpl) return;
      const parsed = projectSchema.safeParse(tpl.project);
      if (!parsed.success) return;
      set({ project: parsed.data, selectedId: null });
      persistProject(parsed.data);
    },

    deleteTemplate: (index) => {
      const templates = get().templates.filter((_, i) => i !== index);
      set({ templates });
      persistTemplates(templates);
    },

    resetProject: () => {
      const project = defaultProject(get().project.preset);
      set({ project, selectedId: null });
      persistProject(project);
    },

    loadPersisted: () => {
      set({ templates: loadTemplates() });
      try {
        const raw = localStorage.getItem(PROJECT_KEY);
        if (!raw) return;
        const parsed = projectSchema.safeParse(JSON.parse(raw));
        if (parsed.success) set({ project: parsed.data });
      } catch {
        /* corrupted autosave — keep defaults */
      }
    },
  };
});
