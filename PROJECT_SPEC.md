# PROJECT_SPEC.md — insta-feed (피드 캔버스 스튜디오)

> 이 문서는 이 레포의 설계·토폴로지·데이터모델의 **단일 진실 공급원**이다.
> 운영 규칙은 `CLAUDE.md`, UI/UX 규칙은 `DESIGN.md`를 따른다.

---

## §1 무엇을 만드는가

인스타그램 피드용 **사진·동영상 제작 웹 에디터**.

- 배경 미디어(사진 또는 영상)를 **파일 업로드** 또는 **URL 링크** 두 가지 방법으로 넣는다.
- 그 위에 **텍스트 레이어**(다중, 위치 자유 배치·드래그)와 **이미지 레이어**(로고/스티커)를 얹는다.
- 캔버스는 **9:16 (1080×1920, 스토리·릴스)** 와 **4:5 (1080×1350, 피드)** 두 포맷을 지원한다.
- 결과물: 사진 배경 → **PNG/JPG**(브라우저에서 즉시 저장), 영상 배경 → **MP4**(로컬 ffmpeg 단일 패스 렌더).
- 레퍼런스 영상(에디터 툴 화면 녹화)의 기능 구성을 따른다: 레이어 카드 패널, 폰트/굵기/크기/투명도/너비/자간/행간/회전,
  색/배경/외곽선/그림자, 정렬, 스냅 가이드(3분할·중앙·안전여백), 하단 어둡게(스크림), 내 템플릿, @아이디·NOTICE 배지 기본 템플릿.

## §2 토폴로지

```
브라우저 (에디터 UI + Canvas2D 익스포터)
   │  ── 파일 업로드(스트리밍) / URL 임포트 요청 / 렌더 요청(JSON + overlay PNG base64)
   ▼
Next.js 14 (localhost:3200, App Router, Node runtime)
   ├─ /api/upload          스트리밍 저장 → ffprobe → MediaAsset
   ├─ /api/import-url      직접 미디어 URL 다운로드(+ 선택적 yt-dlp 폴백) → MediaAsset
   ├─ /api/media[/id]      미디어 라이브러리 목록 / Range 스트리밍 / 삭제
   ├─ /api/render          렌더 잡 생성(202) → in-process 큐
   └─ /api/render/[id]     상태 폴링 / [id]/download 결과 MP4
   ▼
로컬 ffmpeg (동일 머신, spawn)  ←  STORAGE_ROOT(기본 <repo>/workspace)
```

- **모든 무거운 미디어 처리는 로컬 ffmpeg**에서 돈다. 서버리스/Edge 배포 금지 — 렌더 워커는 Next.js 서버와 같은 머신의 프로세스다.
- 절대경로 하드코딩 금지: `STORAGE_ROOT`, `FFMPEG_PATH`, `FFPROBE_PATH`, `YTDLP_PATH` 는 env 주입(기본값은 PATH/`<repo>/workspace`).
- 포트는 **3200** 고정 (`pnpm dev` / `pnpm start`).

## §3 저장 레이아웃 (STORAGE_ROOT, gitignore됨)

```
workspace/
  uploads/{assetId}.{ext}     미디어 바이트
  uploads/{assetId}.json      MediaAsset 메타데이터 (zod 검증)
  renders/{jobId}/overlay.png 클라이언트가 평면화한 오버레이
  renders/{jobId}/input.json  렌더 입력 스냅샷
  renders/{jobId}/out.mp4     결과물
  renders/{jobId}/job.json    잡 상태 (서버 재시작 후에도 완료 잡 조회 가능)
  tmp/                        업로드/다운로드 임시 파일
```

## §4 데이터 모델 (단일 계약: `src/lib/schemas.ts`)

프론트와 백엔드가 **같은 zod 스키마**를 import한다. API 경계는 전부 zod로 검증한다.

- `Project` = `{ version: 1, preset: 'story-9x16'|'feed-4x5', background, scrim, layers[] }`
- `TextLayer` = 중심좌표(x,y) + 회전/투명도 + `fontId/weight/size/letterSpacing/lineHeight/align/color/maxWidth`
  + `bg`(줄 단위 하이라이트 박스) + `stroke`(외곽선) + `shadow`(그림자). 좌표계는 캔버스 픽셀(1080 기준).
- `ImageLayer` = assetId + 중심좌표 + width(px, 비율 유지).
- `Background` = `{ assetId|null, fit: cover|contain-blur|contain-color, zoom, offsetX/Y, color }`
- `Scrim` = 하단 어둡게 그라디언트 `{ enabled, strength, height }`
- `MediaAsset` = 서버 probe 결과(kind/width/height/duration/fps/bitrate/hasAudio/audioCodec/url).
- `RenderRequest` = `{ assetId, preset, scale(1|2), background, overlayPng(dataURL), mode(fast|quality) }`
- `RenderJob` = `{ id, status: queued|processing|done|error, progress, encoder, outputUrl, ... }`

프로젝트 문서는 localStorage에 자동 저장(`insta-feed:project:v1`), 템플릿은 `insta-feed:templates:v1`.

## §5 WYSIWYG 원칙 (프리뷰 = 결과물)

기하·레이아웃 수학은 **한 곳에만** 존재하고 세 소비자가 공유한다:

- `src/lib/geometry.ts` — cover 크롭/contain 배치(줌·팬 포함). DOM 프리뷰, Canvas 익스포터, **ffmpeg 필터 빌더**가 동일 함수 사용.
- `src/lib/textlayout.ts` — 캔버스 measureText 기반 줄바꿈/줄폭 계산. DOM 프리뷰도 이 결과로 줄을 그리므로 픽셀 단위로 일치.
- `src/lib/exporter.ts` — Canvas2D 합성기. 사진 저장(PNG/JPG)과 영상 오버레이 PNG 생성이 같은 그리기 코드를 쓴다.

## §6 렌더 파이프라인 (속도 우선, 원본 품질 유지)

1. **오버레이 평면화(클라이언트)**: 텍스트·스티커·스크림을 브라우저 Canvas2D로 출력 해상도의 투명 PNG 한 장으로 굽는다.
   → 서버는 프레임별 텍스트 렌더링이 전혀 없다 (Remotion류 프레임 렌더 대비 수십 배 빠름).
2. **단일 패스 ffmpeg**: `crop(소스 공간) → scale(lanczos) → overlay` 를 한 번의 decode/encode로 처리.
   크롭을 스케일보다 먼저 해 스케일러가 만지는 픽셀 수를 줄인다. 소스가 타깃과 같으면 crop/scale 생략(`null`).
3. **하드웨어 인코더 자동 감지**: `h264_videotoolbox`(Apple) → `h264_nvenc` → `h264_qsv` → `libx264` 폴백.
   목록에 있어도 실패할 수 있으므로(예: GPU 없는 nvenc) 실패 시 libx264로 1회 자동 재시도.
4. **품질 바닥**: libx264 `crf 17 veryfast`(fast) / `crf 16 medium`(quality). HW 인코더는
   `max(10Mbps×해상도비, 소스 비트레이트×1.5)` 로 비트레이트 지정 — 원본보다 낮아지지 않게.
5. **오디오 무재인코딩**: aac/mp3/ac3/eac3는 `-c:a copy`, 그 외만 aac 192k.
6. fps/길이는 소스 그대로. `-movflags +faststart`, `-threads 0`, `-progress pipe:1` 로 진행률 폴링.
7. 해상도 옵션: 1× (1080폭) / 2× (2160폭). 오버레이 PNG도 같은 해상도로 클라이언트에서 생성.
8. **contain-blur** 배경은 ffmpeg에서 ¼ 해상도 gblur 후 확대(클라이언트 프리뷰/사진 export도 동일 방식) — 블러 비용 최소화.
9. 사진 결과물은 **서버를 거치지 않는다** — 브라우저 canvas.toBlob으로 즉시 저장.

측정치(컨테이너 CPU, libx264 veryfast): 10초 1080p→1080×1920 crop+overlay = **약 4.6초 (≈2.2× 실시간)**. HW 인코더에서는 더 빠름.

## §7 렌더 큐 규칙

- in-process FIFO 큐, `RENDER_CONCURRENCY`(기본 1 — ffmpeg 하나가 이미 전 코어 사용).
- 상태 전이는 **조건부**(queued→processing→done|error). queued가 아닌 잡은 절대 재시작하지 않는다(중복 처리 금지).
- 잡 상태는 메모리 + `job.json` 디스크 이중화. 서버 재시작 시 미완료 잡은 error로 보고된다.

## §8 폰트

- 셀프호스팅 woff2 (`public/fonts/`, OFL 라이선스): Noto Sans KR(가변, **기본 — 레퍼런스와 동일**), Pretendard(가변),
  검은고딕(Black Han Sans), 도현, 주아, 나눔명조(400/700/800), 나눔펜, Anton, Bebas Neue, Montserrat(가변), Playfair Display(가변).
- 레지스트리는 `src/lib/fonts.ts` 단일 소스. `family` 문자열은 `globals.css`의 @font-face와 일치해야 한다.
- 새 폰트 추가 절차: woff2를 `public/fonts/`에 넣고 → @font-face 추가 → `FONTS` 배열에 등록. (끝 — 프리뷰/익스포터 자동 반영.)

## §9 실행 환경

- Node 20+ / pnpm 10 (`packageManager` 고정) / Next.js 14.2.x / Tailwind 3.4 / TypeScript strict.
- **ffmpeg + ffprobe 필수** (macOS: `brew install ffmpeg`). env로 경로 재정의 가능.
- 선택: yt-dlp (페이지 URL 임포트용). 없으면 직접 미디어 URL만 지원.
- `pnpm dev` → http://localhost:3200

## §10 하지 않는 것

- 소셜 퍼블리싱/자동 업로드, 다중 사용자 협업, AI 문구 생성 (명시 요청 전까지).
- R2/클라우드 스토리지 — 로컬 workspace only.
- 서버사이드 텍스트 렌더링(SVG/드로우텍스트) — 클라이언트 평면화가 유일 경로.

## §11 Decisions

- 2026-07-11: 오버레이는 클라이언트 Canvas2D에서 평면화해 서버로 보낸다. 이유: WYSIWYG 보장 + 서버 폰트 스택 제거 + 렌더 속도.
- 2026-07-11: 하드웨어 인코더 감지 후 실패 시 libx264 1회 폴백. 이유: `-encoders` 목록은 사용 가능성을 보장하지 않음.
- 2026-07-11: 사진 export는 100% 클라이언트. 이유: 서버 왕복 제거(즉시 저장), 품질 손실 없음(PNG 무손실/JPG 0.95).
- 2026-07-11: 폰트는 TTF를 woff2로 압축해 커밋(~9.4MB). 이유: 오프라인/재현성, 프리뷰·익스포터 폰트 동일성.
- 2026-07-11: URL 임포트는 undici + EnvHttpProxyAgent(프록시 환경 대응), HTML 응답이면 yt-dlp 폴백(설치 시).

## §12 Known Issues

- Safari: Canvas2D `letterSpacing` 미지원 → 문자 단위 수동 렌더 폴백 사용(층간 미세 커닝 차이 가능).
- contain-blur 프리뷰의 CSS blur와 ffmpeg gblur는 근사 일치(장식용 배경이라 허용).
- yt-dlp 임포트는 원본 사이트 정책/추출기 변경에 취약 — 실패 시 직접 파일 URL 사용 권장.
- `request.formData()` 대신 raw body 스트리밍 업로드를 쓰므로, 클라이언트는 반드시 `?filename=` 쿼리로 파일명을 전달해야 한다.
