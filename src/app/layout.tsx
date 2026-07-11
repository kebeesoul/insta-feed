import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "피드 캔버스 스튜디오",
  description:
    "인스타그램 피드용 사진·영상 제작 도구 — 9:16 스토리·릴스와 4:5 피드, 텍스트 오버레이, 고속 로컬 렌더링",
};

export const viewport: Viewport = {
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <html lang="ko">
      <body className="font-sans">{children}</body>
    </html>
  );
}
