# 피드 캔버스 스튜디오 (insta-feed)

인스타그램 피드용 **사진·동영상 제작 웹 에디터**. 배경 미디어(사진/영상) 위에 텍스트를 얹어
**9:16 스토리·릴스 (1080×1920)** 와 **4:5 피드 (1080×1350)** 결과물을 만듭니다.

![preview](docs/preview.png)

## 주요 기능

- **배경 넣기 2가지 방법**: 파일 업로드(드래그&드롭) / **URL 링크 임포트** (직접 미디어 링크, yt-dlp 설치 시 페이지 링크도)
- **텍스트 레이어**: 위치 드래그(스냅 가이드), 다중 레이어, 폰트/굵기/크기/투명도/줄바꿈 너비/자간/행간/회전,
  색·배경 하이라이트 박스·외곽선·그림자, 좌/중/우 정렬
- **한글·영문 폰트 12종 셀프호스팅**: Noto Sans KR(기본), Pretendard, 검은고딕, 도현, 주아, 나눔명조, 나눔펜,
  Anton, Bebas Neue, Montserrat, Playfair Display — 추가도 쉬움 (`src/lib/fonts.ts`)
- **이미지 레이어**(로고/스티커), 하단 어둡게 그라디언트, 안전여백/3분할/십자선 가이드(저장 시 제외), 내 템플릿
- **내보내기**:
  - 사진 배경 → PNG/JPG **브라우저에서 즉시 저장** (서버 왕복 없음)
  - 영상 배경 → **MP4 고속 렌더** (단일 패스 ffmpeg, 하드웨어 인코더 자동 감지, 오디오 무재인코딩, 원본 품질 유지)
  - 1× / 2× (2160폭) 해상도, 속도 우선/품질 우선 모드

## 요구 사항

- Node 20+, pnpm 10 (`corepack enable`)
- **ffmpeg + ffprobe** — macOS: `brew install ffmpeg`
- (선택) yt-dlp — 페이지 URL(유튜브 등) 임포트용

## 시작하기

```bash
pnpm install
pnpm workspace:prepare   # workspace/ 저장 폴더 생성 (자동 생성되기도 함)
pnpm dev                 # http://localhost:3200
```

프로덕션:

```bash
pnpm build && pnpm start   # 포트 3200
```

환경변수(선택, `.env.example` 참고): `STORAGE_ROOT`, `FFMPEG_PATH`, `FFPROBE_PATH`, `YTDLP_PATH`,
`RENDER_CONCURRENCY`, `MAX_MEDIA_MB`.

## 개발

```bash
pnpm type-check   # TypeScript strict
pnpm test         # vitest (지오메트리/스키마/ffmpeg 인자 빌더)
pnpm lint
```

## 구조 (프론트·백엔드 계약)

프론트와 백엔드는 `src/lib/schemas.ts`(zod)와 `src/lib/geometry.ts`·`src/lib/textlayout.ts`를 **공유**합니다.
프리뷰(DOM), 사진 익스포터(Canvas2D), 영상 렌더(ffmpeg)가 전부 같은 수학을 쓰므로 화면에 보이는 그대로 저장됩니다.

```
src/lib/          schemas(계약) · geometry · textlayout · fonts · exporter · store · api
src/lib/server/   storage · ffprobe · ffmpeg(필터/인코더) · jobs(큐) · download(URL 임포트)
src/app/api/      upload · import-url · media[/id] · render[/jobId][/download]
src/components/   Editor · Stage(드래그/스냅) · LayersPanel · BackgroundPanel · ExportPanel
```

렌더 속도 전략과 설계 결정은 **`PROJECT_SPEC.md`** 를 보세요 (§6 렌더 파이프라인).

## 라이선스 고지

`public/fonts/`의 폰트는 SIL Open Font License(OFL) 등 자유 라이선스입니다
(Google Fonts: Noto Sans KR·검은고딕·도현·주아·나눔명조·나눔펜·Anton·Bebas Neue·Montserrat·Playfair Display,
그리고 Pretendard).
