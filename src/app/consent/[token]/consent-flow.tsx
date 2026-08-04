"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConsentSignStep } from "./sign-form";

/**
 * 모바일에서 한 화면에 몰아넣지 않고 "읽기 → 서명"으로 단계를 나눈다.
 * 각 단계는 하단에 고정된 큰 버튼 하나만 누르면 되도록 구성한다.
 */
export function ConsentFlow({
  token,
  shopName,
  formTitle,
  shopAddress,
  shopPhone,
  content,
  defaultName,
}: {
  token: string;
  shopName: string;
  formTitle: string;
  shopAddress: string;
  shopPhone: string;
  content: string;
  defaultName: string;
}) {
  const [step, setStep] = useState<"read" | "sign">("read");

  if (step === "sign") {
    return (
      <ConsentSignStep
        token={token}
        defaultName={defaultName}
        onBack={() => setStep("read")}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-6">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm font-semibold text-primary">{shopName}</p>
          <h1 className="mt-1 text-xl font-bold">{formTitle}</h1>
          {(shopAddress || shopPhone) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {[shopAddress, shopPhone].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        <div className="rounded-xl border bg-card p-4">
          <p className="whitespace-pre-wrap text-[15px] leading-[1.7] text-foreground">
            {content}
          </p>
        </div>
      </div>

      <div className="glass-toolbar sticky bottom-0 border-t p-4">
        <Button
          className="h-14 w-full rounded-xl text-base font-semibold"
          onClick={() => setStep("sign")}
        >
          내용을 확인했어요, 서명할게요
        </Button>
      </div>
    </div>
  );
}
