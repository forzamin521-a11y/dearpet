"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, Eraser } from "lucide-react";
import { signConsent } from "@/lib/actions/messaging";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** 동의서 서명 단계: 전체 화면을 차지해 이름 입력과 서명에만 집중하게 한다. */
export function ConsentSignStep({
  token,
  defaultName,
  onBack,
}: {
  token: string;
  defaultName: string;
  onBack: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(defaultName);
  const [hasDrawn, setHasDrawn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true;
    const ctx = canvasRef.current!.getContext("2d")!;
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    const { x, y } = getPos(e);
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1c1c1e";
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawn(true);
  };

  const handleUp = () => {
    drawing.current = false;
  };

  const clear = () => {
    const canvas = canvasRef.current!;
    canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const submit = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL("image/png");
    startTransition(async () => {
      const result = await signConsent(token, name, dataUrl);
      if (result.ok) {
        toast.success("서명이 완료되었습니다. 감사합니다!");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="glass-toolbar sticky top-0 flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <button
          type="button"
          onClick={onBack}
          className="flex size-9 items-center justify-center rounded-full transition-[transform] duration-100 active:scale-90"
          aria-label="뒤로"
        >
          <ChevronLeft className="size-5" />
        </button>
        <h1 className="text-sm font-semibold">서명하기</h1>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div className="space-y-1.5">
          <Label htmlFor="signer-name">서명자 이름</Label>
          <Input
            id="signer-name"
            className="h-12 text-base"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label>여기에 서명해 주세요</Label>
            <Button
              size="sm"
              variant="ghost"
              onClick={clear}
              disabled={!hasDrawn}
            >
              <Eraser /> 지우기
            </Button>
          </div>
          <canvas
            ref={canvasRef}
            width={800}
            height={400}
            className="h-64 w-full touch-none rounded-2xl border-2 border-dashed bg-white sm:h-72"
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            onPointerLeave={handleUp}
          />
          <p className="text-xs text-muted-foreground">
            손가락으로 위 네모 칸 안에 서명해 주세요.
          </p>
        </div>
      </div>

      <div className="glass-toolbar sticky bottom-0 border-t p-4">
        <Button
          className="h-14 w-full rounded-xl text-base font-semibold"
          disabled={!name.trim() || !hasDrawn || pending}
          onClick={submit}
        >
          {pending ? "제출 중..." : "동의하고 서명 제출"}
        </Button>
      </div>
    </div>
  );
}
