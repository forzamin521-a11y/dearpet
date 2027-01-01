import type { Metadata, Viewport } from "next";
import { Geist_Mono, Noto_Sans_KR } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const notoSansKr = Noto_Sans_KR({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "DearPet — 애견미용 예약관리",
    template: "%s | DearPet",
  },
  description: "애견미용 매장을 위한 예약·고객·매출 관리 서비스",
  appleWebApp: { title: "DearPet", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#fff8f7",
  // 홈 화면 앱으로 열었을 때 env(safe-area-inset-*) 여백을 쓸 수 있게 한다
  viewportFit: "cover",
};

// 크롬의 설치 창 이벤트는 화면이 준비되기 전에 올 수 있어 먼저 받아 둔다.
// "홈 화면에 추가" 버튼(src/components/install-app.tsx)이 꺼내 쓴다.
const CAPTURE_INSTALL_PROMPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__installPrompt=e});addEventListener("appinstalled",function(){window.__installPrompt=null})`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${notoSansKr.variable} ${geistMono.variable} h-dvh antialiased`}
    >
      <body className="flex h-dvh flex-col overflow-hidden pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_INSTALL_PROMPT }} />
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
