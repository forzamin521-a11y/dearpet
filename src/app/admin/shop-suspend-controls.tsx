"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setShopStatus } from "@/lib/actions/auth";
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
import type { Shop } from "@/lib/types";

/** 매장 승인/정지/재개 컨트롤. 정지 시 소속 실장 계정도 함께 차단됨을 명확히 안내한다. */
export function ShopSuspendControls({
  shop,
  ownerName,
  staffCount,
  size = "sm",
}: {
  shop: Shop;
  ownerName: string | null;
  staffCount: number;
  size?: "sm" | "default";
}) {
  const [pending, startTransition] = useTransition();
  const [confirmSuspend, setConfirmSuspend] = useState(false);

  const update = (status: "approved" | "suspended" | "pending") => {
    startTransition(async () => {
      const result = await setShopStatus(shop.id, status);
      if (result.ok) toast.success("변경되었습니다.");
      else toast.error(result.error);
      setConfirmSuspend(false);
    });
  };

  return (
    <>
      <div className="flex shrink-0 gap-2">
        {shop.status !== "approved" && (
          <Button size={size} disabled={pending} onClick={() => update("approved")}>
            승인
          </Button>
        )}
        {shop.status === "approved" && (
          <Button
            size={size}
            variant="destructive"
            disabled={pending}
            onClick={() => setConfirmSuspend(true)}
          >
            정지
          </Button>
        )}
        {shop.status === "suspended" && (
          <Button
            size={size}
            variant="outline"
            disabled={pending}
            onClick={() => update("approved")}
          >
            정지 해제
          </Button>
        )}
      </div>

      <AlertDialog open={confirmSuspend} onOpenChange={setConfirmSuspend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>&apos;{shop.name}&apos;을 정지할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              {ownerName && `원장 ${ownerName}`}
              {staffCount > 0 && ` 및 실장 ${staffCount}명`}
              {(ownerName || staffCount > 0) && "의 "}
              계정이 모두 즉시 로그인 차단됩니다. 예약·매출 데이터는 삭제되지
              않으며, 언제든 다시 해제할 수 있습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction onClick={() => update("suspended")}>
              정지
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
