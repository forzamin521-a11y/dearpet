"use client";

import { useState, useSyncExternalStore } from "react";
import { Copy, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** 크롬 계열이 넘겨준 설치 창 (src/app/layout.tsx의 인라인 스크립트가 저장) */
    __installPrompt?: InstallPromptEvent | null;
  }
}

/** 이미 홈 화면 앱으로 실행 중인지 */
function isInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

type Guide = "ios-safari" | "ios-other" | "ios-inapp" | "android" | "android-inapp" | "desktop";

function detectGuide(): Guide {
  const ua = navigator.userAgent;
  // 네이버·카카오톡 등 다른 앱 안에서 열린 화면 (안드로이드 웹뷰는 "; wv" 포함)
  const inApp = /NAVER|KAKAOTALK|Instagram|FBAN|FBAV|Line\/|DaumApps|; wv\)/i.test(ua);
  // 아이패드는 기본적으로 Mac으로 표시된다
  const ios =
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) {
    if (inApp) return "ios-inapp";
    return /CriOS|FxiOS|EdgiOS|Whale/.test(ua) ? "ios-other" : "ios-safari";
  }
  if (/Android/.test(ua)) return inApp ? "android-inapp" : "android";
  return "desktop";
}

const ADD = <b>‘홈 화면에 추가’</b>;

/** 아이폰의 공유 버튼 모양 */
function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mx-0.5 inline size-5 align-text-bottom text-blue-500"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="공유"
    >
      <path d="M8 9H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-2M12 15V3M8.5 6.5 12 3l3.5 3.5" />
    </svg>
  );
}

const GUIDES: Record<Guide, { intro: string; steps: React.ReactNode[] }> = {
  "ios-safari": {
    intro: "아이폰은 아래 순서로 직접 추가해야 해요. 한 번만 하면 됩니다.",
    steps: [
      <>
        화면의 <ShareIcon /> <b>공유</b> 버튼을 누르세요. 안 보이면 <b>⋯</b> 버튼
        안에 있어요.
      </>,
      <>목록을 아래로 내려 {ADD}를 누르세요.</>,
      <>
        오른쪽 위 <b>‘추가’</b>를 누르면 끝!
      </>,
    ],
  },
  "ios-other": {
    intro: "아이폰은 아래 순서로 직접 추가해야 해요. 한 번만 하면 됩니다.",
    steps: [
      <>
        주소창 옆이나 메뉴(<b>⋯</b>)의 <ShareIcon /> <b>공유</b> 버튼을 누르세요.
      </>,
      <>
        목록을 아래로 내려 {ADD}를 누르세요. 없으면 <b>Safari</b>에서 열어 주세요.
      </>,
      <>
        <b>‘추가’</b>를 누르면 끝!
      </>,
    ],
  },
  "ios-inapp": {
    intro: "지금은 다른 앱 안에서 열려 있어요. Safari에서 추가해 주세요.",
    steps: [
      <>
        아래 <b>주소 복사</b>를 누르세요.
      </>,
      <>
        아이폰의 <b>Safari</b>(나침반 모양) 앱을 열고 주소창에 붙여넣으세요.
      </>,
      <>
        <ShareIcon /> <b>공유</b> 버튼 → {ADD} → <b>‘추가’</b>를 누르면 끝!
      </>,
    ],
  },
  android: {
    intro: "아래 순서로 추가해 주세요.",
    steps: [
      <>
        브라우저 메뉴(<b>⋮</b> 또는 <b>≡</b>)를 누르세요.
      </>,
      <>
        {ADD} 또는 <b>‘앱 설치’</b>를 누르세요.
      </>,
    ],
  },
  "android-inapp": {
    intro: "지금은 다른 앱 안에서 열려 있어요. Chrome에서 추가해 주세요.",
    steps: [
      <>
        아래 <b>주소 복사</b>를 누르세요.
      </>,
      <>
        <b>Chrome</b> 앱을 열고 주소창에 붙여넣으세요.
      </>,
      <>
        로그인 화면의 <b>‘홈 화면에 추가’</b> 버튼을 누르면 끝!
      </>,
    ],
  },
  desktop: {
    intro: "휴대폰에서 쓰시려면 휴대폰으로 아래 주소를 열어 주세요.",
    steps: [
      <>
        휴대폰에서 이 주소를 열고 <b>‘홈 화면에 추가’</b> 버튼을 누르세요.
      </>,
      <>
        PC는 Chrome이나 Edge 주소창 오른쪽의 <b>설치</b> 아이콘으로 추가할 수
        있어요.
      </>,
    ],
  },
};

/**
 * "홈 화면에 추가" 버튼.
 * 안드로이드·PC 크롬 계열은 설치 창을 바로 띄우고, 웹에서 설치 창을 띄울 수 없는
 * 아이폰과 네이버·카카오톡 앱 안에서는 따라 할 순서를 보여준다. 이미 추가해 실행 중이면 숨긴다.
 */
export function InstallApp({ variant }: { variant: "sidebar" | "button" }) {
  const installed = useSyncExternalStore(subscribe, isInstalled, () => true);
  const [guide, setGuide] = useState<Guide | null>(null);
  if (installed) return null;

  const handleClick = async () => {
    const installPrompt = window.__installPrompt;
    if (!installPrompt) {
      setGuide(detectGuide());
      return;
    }
    // 설치 창은 한 번만 쓸 수 있다. 취소하면 브라우저가 나중에 새로 넘겨준다.
    window.__installPrompt = null;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") toast.success("홈 화면에 추가했습니다.");
  };

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      toast.success("주소를 복사했습니다.");
    } catch {
      toast.error("복사하지 못했습니다. 주소를 길게 눌러 복사해 주세요.");
    }
  };

  return (
    <>
      {variant === "sidebar" ? (
        <SidebarMenuItem>
          <SidebarMenuButton onClick={handleClick} tooltip="홈 화면에 추가">
            <Smartphone />
            <span>홈 화면에 추가</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ) : (
        <Button variant="outline" className="w-full" onClick={handleClick}>
          <Smartphone /> 홈 화면에 추가
        </Button>
      )}

      {guide && (
        <Dialog open onOpenChange={(open) => !open && setGuide(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>홈 화면에 추가하기</DialogTitle>
              <DialogDescription>{GUIDES[guide].intro}</DialogDescription>
            </DialogHeader>
            <ol className="space-y-3">
              {GUIDES[guide].steps.map((step, i) => (
                <li key={i} className="flex gap-3 text-base leading-relaxed">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            {(guide.endsWith("inapp") || guide === "desktop") && (
              <div className="flex items-center gap-2 rounded-lg bg-secondary p-2 pl-3">
                <span className="min-w-0 flex-1 break-all select-all">
                  {window.location.origin}
                </span>
                <Button size="sm" onClick={copyAddress}>
                  <Copy /> 주소 복사
                </Button>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              추가한 뒤 처음 열 때는 로그인을 한 번 더 해야 할 수 있어요.
            </p>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
