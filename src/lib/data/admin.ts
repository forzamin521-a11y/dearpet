import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { monthRangeKst } from "@/lib/time";
import type { AlimtalkKind, Profile, Shop } from "@/lib/types";

export interface ShopMonthStats {
  reservationsTotal: number;
  reservationsCompleted: number;
  reservationsCanceled: number;
  reservationsNoShow: number;
  salesTotal: number;
  salesCount: number;
  alimtalkSent: number;
  alimtalkFailed: number;
  alimtalkSimulated: number;
  alimtalkTotal: number;
}

function emptyStats(): ShopMonthStats {
  return {
    reservationsTotal: 0,
    reservationsCompleted: 0,
    reservationsCanceled: 0,
    reservationsNoShow: 0,
    salesTotal: 0,
    salesCount: 0,
    alimtalkSent: 0,
    alimtalkFailed: 0,
    alimtalkSimulated: 0,
    alimtalkTotal: 0,
  };
}

export interface ShopOverviewRow {
  shop: Shop;
  ownerName: string | null;
  staffCount: number;
  stats: ShopMonthStats;
}

/**
 * 슈퍼관리자 개요/매장관리 화면용: 전체 매장 + 지정 월(KST) 통계.
 * RLS를 우회해야 하므로(다른 매장 데이터 조회) admin 클라이언트를 사용한다.
 */
export async function getShopsOverview(month: string): Promise<ShopOverviewRow[]> {
  const admin = createAdminClient();
  const { start, endExclusive, startISO, endISO } = monthRangeKst(month);

  const [shopsRes, profilesRes, reservationsRes, salesRes, logsRes] =
    await Promise.all([
      admin.from("shops").select("*").order("created_at", { ascending: false }),
      admin.from("profiles").select("id, shop_id, role, name"),
      admin
        .from("reservations")
        .select("shop_id, status")
        .eq("imported", false)
        .gte("date", start)
        .lt("date", endExclusive),
      admin
        .from("sales")
        .select("shop_id, total_amount")
        .gte("sale_date", start)
        .lt("sale_date", endExclusive),
      admin
        .from("alimtalk_logs")
        .select("shop_id, status")
        .gte("created_at", startISO)
        .lt("created_at", endISO),
    ]);

  const shops = (shopsRes.data ?? []) as Shop[];
  const profiles = (profilesRes.data ?? []) as Array<
    Pick<Profile, "id" | "shop_id" | "role" | "name">
  >;
  const reservations = (reservationsRes.data ?? []) as Array<{
    shop_id: string;
    status: string;
  }>;
  const sales = (salesRes.data ?? []) as Array<{
    shop_id: string;
    total_amount: number;
  }>;
  const logs = (logsRes.data ?? []) as Array<{ shop_id: string; status: string }>;

  const statsByShop = new Map<string, ShopMonthStats>();
  const ensure = (shopId: string) => {
    let s = statsByShop.get(shopId);
    if (!s) {
      s = emptyStats();
      statsByShop.set(shopId, s);
    }
    return s;
  };

  for (const r of reservations) {
    if (r.status === "deleted") continue;
    const s = ensure(r.shop_id);
    s.reservationsTotal++;
    if (r.status === "completed") s.reservationsCompleted++;
    if (r.status === "canceled") s.reservationsCanceled++;
    if (r.status === "no_show") s.reservationsNoShow++;
  }
  for (const sale of sales) {
    const s = ensure(sale.shop_id);
    s.salesTotal += sale.total_amount;
    s.salesCount++;
  }
  for (const log of logs) {
    const s = ensure(log.shop_id);
    s.alimtalkTotal++;
    if (log.status === "sent") s.alimtalkSent++;
    else if (log.status === "failed") s.alimtalkFailed++;
    else s.alimtalkSimulated++;
  }

  const ownerByShop = new Map<string, string>();
  const staffCountByShop = new Map<string, number>();
  for (const p of profiles) {
    if (!p.shop_id) continue;
    if (p.role === "owner") ownerByShop.set(p.shop_id, p.name);
    if (p.role === "staff") {
      staffCountByShop.set(p.shop_id, (staffCountByShop.get(p.shop_id) ?? 0) + 1);
    }
  }

  return shops.map((shop) => ({
    shop,
    ownerName: ownerByShop.get(shop.id) ?? null,
    staffCount: staffCountByShop.get(shop.id) ?? 0,
    stats: statsByShop.get(shop.id) ?? emptyStats(),
  }));
}

export interface ShopDetail {
  shop: Shop;
  /** 원장 + 실장 전체 (매장 정지 시 함께 로그인이 차단되는 계정들) */
  staff: Profile[];
  stats: ShopMonthStats;
  alimtalkByKind: Array<{ kind: AlimtalkKind; count: number }>;
  dailySales: Array<{ date: string; total: number }>;
}

/** 슈퍼관리자: 특정 매장의 상세 + 지정 월(KST) 통계 */
export async function getShopDetail(
  shopId: string,
  month: string
): Promise<ShopDetail | null> {
  const admin = createAdminClient();
  const { data: shop } = await admin
    .from("shops")
    .select("*")
    .eq("id", shopId)
    .single();
  if (!shop) return null;

  const { start, endExclusive, startISO, endISO } = monthRangeKst(month);

  const [staffRes, reservationsRes, salesRes, logsRes] = await Promise.all([
    admin
      .from("profiles")
      .select("*")
      .eq("shop_id", shopId)
      .order("role")
      .order("created_at"),
    admin
      .from("reservations")
      .select("status")
      .eq("shop_id", shopId)
      .eq("imported", false)
      .gte("date", start)
      .lt("date", endExclusive),
    admin
      .from("sales")
      .select("sale_date, total_amount")
      .eq("shop_id", shopId)
      .gte("sale_date", start)
      .lt("sale_date", endExclusive),
    admin
      .from("alimtalk_logs")
      .select("kind, status")
      .eq("shop_id", shopId)
      .gte("created_at", startISO)
      .lt("created_at", endISO),
  ]);

  const reservations = (reservationsRes.data ?? []) as Array<{ status: string }>;
  const sales = (salesRes.data ?? []) as Array<{
    sale_date: string;
    total_amount: number;
  }>;
  const logs = (logsRes.data ?? []) as Array<{
    kind: AlimtalkKind;
    status: string;
  }>;

  const stats = emptyStats();
  for (const r of reservations) {
    if (r.status === "deleted") continue;
    stats.reservationsTotal++;
    if (r.status === "completed") stats.reservationsCompleted++;
    if (r.status === "canceled") stats.reservationsCanceled++;
    if (r.status === "no_show") stats.reservationsNoShow++;
  }

  const dailyMap = new Map<string, number>();
  for (const s of sales) {
    stats.salesTotal += s.total_amount;
    stats.salesCount++;
    dailyMap.set(s.sale_date, (dailyMap.get(s.sale_date) ?? 0) + s.total_amount);
  }

  // 종류별 발송 집계는 실제 성공(sent) 건만 센다 — 상단 KPI(알림톡 발송)와 합계를 맞추기 위함
  const kindMap = new Map<AlimtalkKind, number>();
  for (const log of logs) {
    stats.alimtalkTotal++;
    if (log.status === "sent") {
      stats.alimtalkSent++;
      kindMap.set(log.kind, (kindMap.get(log.kind) ?? 0) + 1);
    } else if (log.status === "failed") {
      stats.alimtalkFailed++;
    } else {
      stats.alimtalkSimulated++;
    }
  }

  return {
    shop: shop as Shop,
    staff: (staffRes.data ?? []) as Profile[],
    stats,
    alimtalkByKind: [...kindMap.entries()]
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count),
    dailySales: [...dailyMap.entries()]
      .map(([date, total]) => ({ date, total }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
