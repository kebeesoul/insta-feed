/**
 * Font registry — the single source of truth for selectable fonts.
 * Font files are self-hosted in /public/fonts (OFL / SIL licensed) and
 * declared via @font-face in globals.css. The `family` string here must
 * match the @font-face declarations exactly: the DOM preview and the
 * Canvas2D exporter both resolve fonts through document.fonts, so using
 * one registry guarantees WYSIWYG parity.
 */

export interface FontDef {
  /** Stable id persisted inside project JSON. Never rename. */
  id: string;
  /** CSS font-family (must match @font-face). */
  family: string;
  /** UI label, reference-style: "분류 · 이름". */
  label: string;
  category: "고딕" | "명조" | "디스플레이" | "손글씨" | "영문";
  /** Weights selectable in the UI (must be renderable by the font files). */
  weights: number[];
  defaultWeight: number;
  /** Whether the font has Hangul glyph coverage. */
  hangul: boolean;
  /** Sample string for the font picker preview. */
  sample: string;
}

export const WEIGHT_LABELS: Record<number, string> = {
  100: "매우 가늘게",
  200: "가늘게",
  300: "얇게",
  400: "보통",
  500: "중간",
  600: "약간 굵게",
  700: "굵게",
  800: "더 굵게",
  900: "아주 굵게",
};

export const FONTS: FontDef[] = [
  {
    id: "noto-sans-kr",
    family: "Noto Sans KR",
    label: "고딕 · Noto Sans (기본)",
    category: "고딕",
    weights: [300, 400, 500, 700, 900],
    defaultWeight: 700,
    hangul: true,
    sample: "가나다 ABC",
  },
  {
    id: "pretendard",
    family: "Pretendard",
    label: "고딕 · Pretendard",
    category: "고딕",
    weights: [300, 400, 500, 600, 700, 800, 900],
    defaultWeight: 700,
    hangul: true,
    sample: "가나다 ABC",
  },
  {
    id: "black-han-sans",
    family: "Black Han Sans",
    label: "임팩트 · 검은고딕",
    category: "디스플레이",
    weights: [400],
    defaultWeight: 400,
    hangul: true,
    sample: "임팩트 제목",
  },
  {
    id: "do-hyeon",
    family: "Do Hyeon",
    label: "포스터 · 도현",
    category: "디스플레이",
    weights: [400],
    defaultWeight: 400,
    hangul: true,
    sample: "포스터 제목",
  },
  {
    id: "jua",
    family: "Jua",
    label: "라운드 · 주아",
    category: "디스플레이",
    weights: [400],
    defaultWeight: 400,
    hangul: true,
    sample: "둥글둥글",
  },
  {
    id: "nanum-myeongjo",
    family: "Nanum Myeongjo",
    label: "명조 · 나눔명조",
    category: "명조",
    weights: [400, 700, 800],
    defaultWeight: 700,
    hangul: true,
    sample: "감성 문구",
  },
  {
    id: "nanum-pen",
    family: "Nanum Pen Script",
    label: "손글씨 · 나눔펜",
    category: "손글씨",
    weights: [400],
    defaultWeight: 400,
    hangul: true,
    sample: "손글씨 느낌",
  },
  {
    id: "anton",
    family: "Anton",
    label: "영문 · Anton",
    category: "영문",
    weights: [400],
    defaultWeight: 400,
    hangul: false,
    sample: "IMPACT",
  },
  {
    id: "bebas-neue",
    family: "Bebas Neue",
    label: "영문 · Bebas Neue",
    category: "영문",
    weights: [400],
    defaultWeight: 400,
    hangul: false,
    sample: "HEADLINE",
  },
  {
    id: "montserrat",
    family: "Montserrat",
    label: "영문 · Montserrat",
    category: "영문",
    weights: [300, 400, 500, 600, 700, 800, 900],
    defaultWeight: 700,
    hangul: false,
    sample: "Modern",
  },
  {
    id: "playfair",
    family: "Playfair Display",
    label: "영문 세리프 · Playfair",
    category: "영문",
    weights: [400, 500, 600, 700, 800, 900],
    defaultWeight: 700,
    hangul: false,
    sample: "Elegant",
  },
];

export const DEFAULT_FONT_ID = "noto-sans-kr";

const byId = new Map(FONTS.map((f) => [f.id, f]));

export function getFont(id: string): FontDef {
  return byId.get(id) ?? (byId.get(DEFAULT_FONT_ID) as FontDef);
}

/** Clamp a requested weight to the nearest weight the font actually ships. */
export function nearestWeight(font: FontDef, weight: number): number {
  let best = font.defaultWeight;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const w of font.weights) {
    const d = Math.abs(w - weight);
    if (d < bestDist) {
      best = w;
      bestDist = d;
    }
  }
  return best;
}

/** CSS font shorthand used by both the DOM preview and the canvas exporter. */
export function cssFont(fontId: string, weight: number, sizePx: number): string {
  const font = getFont(fontId);
  const w = nearestWeight(font, weight);
  return `${w} ${sizePx}px "${font.family}"`;
}
