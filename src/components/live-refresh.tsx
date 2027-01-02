"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";

/** 변경 신호를 받을 표 (supabase/migrations/00016 에서 켠 것과 같아야 한다) */
const TABLES = ["reservations", "sales", "customers", "pets", "daily_memos"];
/** 예약 하나를 저장해도 신호가 여러 번 오므로 잠깐 모았다가 한 번만 새로 받는다 */
const DEBOUNCE_MS = 400;
const RETRY_MS = 5_000;
/** 실시간 연결이 안 되는 동안 이 간격으로 다시 연결하면서 화면도 갱신한다 */
const FALLBACK_MS = 30_000;

/**
 * 다른 기기에서 예약이 바뀌면 화면을 최신으로 바꾼다.
 * - 변경 신호(Supabase Realtime)를 받았을 때
 * - 실시간 연결이 안 되는 동안에는 30초마다
 * - 끊겼던 연결이 다시 이어졌거나, 화면으로 돌아왔을 때 (그 사이 놓친 변경을 채운다)
 * router.refresh()라서 입력 중인 내용과 스크롤 위치는 그대로 남는다.
 */
export function LiveRefresh({ shopId }: { shopId: string }) {
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let channel: RealtimeChannel | null = null;
    let connecting = false;
    let ready = false; // 변경 신호를 실제로 받을 수 있는 상태인지

    const schedule = (delay = DEBOUNCE_MS) => {
      clearTimeout(timer);
      timer = setTimeout(refresh, delay);
    };

    const refresh = async () => {
      // 가려진 화면은 돌아올 때 한 번에 갱신한다
      if (document.visibilityState === "hidden") return;
      // 인터넷이 끊긴 채 router.refresh()를 부르면 Next.js가 페이지를 통째로 다시 열어
      // 입력 중인 내용이 사라진다. 연결을 먼저 확인하고, 안 되면 나중에 다시 시도한다.
      try {
        await fetch("/manifest.webmanifest", { method: "HEAD", cache: "no-store" });
      } catch {
        if (alive) schedule(RETRY_MS);
        return;
      }
      if (alive) router.refresh();
    };

    const connect = async () => {
      if (connecting) return;
      connecting = true;
      try {
        // 첫 화면이 느려지지 않도록 화면이 뜬 뒤에 불러온다
        const { createClient } = await import("@/lib/supabase/client");
        const supabase = createClient();
        if (channel) await supabase.removeChannel(channel);
        // 로그인 정보를 먼저 실어야 자기 매장의 신호를 받을 수 있다
        await supabase.realtime.setAuth();
        if (!alive) return;

        const next = supabase.channel(`shop-${shopId}-${crypto.randomUUID()}`);
        for (const table of TABLES) {
          next.on(
            "postgres_changes",
            { event: "*", schema: "public", table, filter: `shop_id=eq.${shopId}` },
            () => schedule()
          );
        }
        // 신호를 받을 준비가 끝난 시점 (처음 연결·재연결 모두) — 그 전에 놓친 변경을 채운다
        next.on("system", {}, (payload) => {
          if (payload.extension !== "postgres_changes" || channel !== next) return;
          ready = payload.status === "ok";
          if (ready) schedule();
        });
        channel = next;
        next.subscribe((status) => {
          if (status !== "SUBSCRIBED" && channel === next) ready = false;
        });
      } catch {
        // 실시간 연결이 안 돼도 화면으로 돌아올 때의 갱신은 계속 동작한다
      } finally {
        connecting = false;
      }
    };

    const onReturn = () => {
      if (document.visibilityState === "hidden") return;
      schedule(0);
      if (!ready || channel?.state !== "joined") connect();
    };

    connect();
    const fallback = setInterval(() => {
      if (!ready) onReturn();
    }, FALLBACK_MS);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(fallback);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("online", onReturn);
      channel?.unsubscribe();
    };
  }, [shopId, router]);

  return null;
}
