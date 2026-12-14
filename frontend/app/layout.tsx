import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "@/styles/globals.css";
import { Analytics } from "@/components/Analytics";
import { asset } from "@/lib/runtime";

const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  weight: "45 920",
  display: "swap",
  variable: "--font-pretendard",
});

export const metadata: Metadata = {
  title: "핸디즈 ERP",
  description:
    "방마다 입실 가능 시각을 예측해, 늦을 방을 먼저 알리고 게스트 이른 입실 문의에 답한다",
  icons: {
    icon: asset("/brand/favicon.png"),
    apple: asset("/brand/apple-touch-icon.png"),
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" className={pretendard.variable}>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
