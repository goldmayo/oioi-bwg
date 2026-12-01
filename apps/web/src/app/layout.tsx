import { GoogleTagManager } from "@next/third-parties/google";
import type { Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";

import { AppProviders } from "@/app/app-providers";

import { DEFAULT_METADATA } from "@/shared/config/site";
import { Toaster } from "@/shared/ui/sonner";

import { InAppBrowserGuard } from "./_ui/in-app-browser-guard";

import "./globals.css";

const pretendard = localFont({
  src: "../../public/fonts/PretendardVariable.woff2",
  variable: "--font-app-sans",
  display: "swap",
  weight: "100 900",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// 설정 파일의 기본 메타데이터 적용
export const metadata = DEFAULT_METADATA;

/**
 * 뷰포트 설정
 */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const gtmId = process.env.NEXT_PUBLIC_GTM_ID;

  return (
    <html lang="ko" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
      </head>
      {gtmId && <GoogleTagManager gtmId={gtmId} />}
      <body className={`${pretendard.variable} ${geistMono.variable} font-sans antialiased`}>
        {/* 인앱 브라우저 탈출을 위한 투명 가드 */}
        <InAppBrowserGuard />
        <AppProviders>{children}</AppProviders>
        <Toaster
          position="top-center"
          expand
          visibleToasts={3}
          duration={4000}
          toastOptions={{
            className: "text-base font-bold tracking-tight px-6 py-3.5 justify-center",
          }}
        />
      </body>
    </html>
  );
}
