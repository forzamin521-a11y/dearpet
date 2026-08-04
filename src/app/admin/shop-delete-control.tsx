"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { deleteShop } from "@/lib/actions/auth";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Shop } from "@/lib/types";

/**
 * 매장 완전 삭제 컨트롤. 예약/매출/고객 등 전체 데이터가 영구 삭제되는
 * 되돌릴 수 없는 작업이라, 정지와 달리 매장명을 직접 입력해야 삭제 버튼이 활성화된다.
 */
export function ShopDeleteControl({
  shop,
  ownerName,
  staffCount,
  size = "sm",
  onDeleted,
}: {
  shop: Shop;
  ownerName: string | null;
  staffCount: number;
  size?: "sm" | "default";
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const canConfirm = confirmText.trim() === shop.name;

  const handleDelete = () => {
    if (!canConfirm) return;
    startTransition(async () => {
      const result = await deleteShop(shop.id);
      if (result.ok) {
        toast.success("매장이 삭제되었습니다.");
        setOpen(false);
        if (onDeleted) onDeleted();
        else router.push("/admin/shops");
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <>
      <Button
        size={size}
        variant="outline"
        className="shrink-0 border-destructive text-destructive hover:bg-destructive/10"
        onClick={() => {
          setConfirmText("");
          setOpen(true);
        }}
      >
        <Trash2 /> 매장 삭제
      </Button>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>&apos;{shop.name}&apos;을 완전히 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              예약·매출·고객·반려동물·서비스·알림톡 기록 등 이 매장의 모든
              데이터가 영구히 삭제됩니다.{" "}
              {ownerName && `원장 ${ownerName}`}
              {staffCount > 0 && ` 및 실장 ${staffCount}명`}
              {(ownerName || staffCount > 0) && "의 "}
              계정도 함께 삭제되어 다시 로그인할 수 없습니다. 되돌릴 수
              없습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <p className="text-sm text-muted-foreground">
              계속하려면 매장명{" "}
              <span className="font-semibold text-foreground">{shop.name}</span>
              을(를) 입력하세요.
            </p>
            <Input
              autoFocus
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={shop.name}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              disabled={!canConfirm || pending}
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              영구 삭제
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
