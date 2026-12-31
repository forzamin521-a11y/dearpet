"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const MAX_AGE_MS = 15_000;

/**
 * 미리 받아 둔(캐시된) 화면을 즉시 보여준 뒤, 오래된 데이터면 뒤에서 최신으로 바꾼다.
 * 다른 직원이 방금 넣은 예약이 캐시 때문에 안 보이는 일을 막는다.
 */
export function RefreshIfStale({ renderedAt }: { renderedAt: number }) {
  const router = useRouter();
  const awaitingRefresh = useRef(false);

  useEffect(() => {
    // 방금 요청한 새로고침의 결과면 다시 요청하지 않는다 (PC 시계가 틀려도 무한 반복 방지)
    if (awaitingRefresh.current) {
      awaitingRefresh.current = false;
      return;
    }
    if (Math.abs(Date.now() - renderedAt) > MAX_AGE_MS) {
      awaitingRefresh.current = true;
      router.refresh();
    }
  }, [renderedAt, router]);

  return null;
}
