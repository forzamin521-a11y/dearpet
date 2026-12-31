import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext, hasPermission } from "@/lib/auth";
import { kstDateString, nowMs } from "@/lib/time";
import type { Customer, Profile, Sale } from "@/lib/types";
import { RefreshIfStale } from "@/components/refresh-if-stale";
import { SalesView } from "./sales-view";

export const metadata: Metadata = { title: "매출 통계" };

// Supabase가 한 번에 돌려주는 최대 행 수
const CHUNK = 1000;

export type SaleWithRelations = Sale & {
  staff: Pick<Profile, "id" | "name" | "emoji"> | null;
  customer: Pick<Customer, "id" | "name"> | null;
};

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; staff?: string }>;
}) {
  const { profile, shop } = await getAuthContext();
  if (!profile || !shop) redirect("/pending");
  if (!hasPermission(profile, "stats")) redirect("/reservations");

  const params = await searchParams;
  const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const from = isDate(params.from) ? params.from! : kstDateString();
  const to = isDate(params.to) ? params.to! : kstDateString();
  const staffFilter = params.staff ?? "all";

  const supabase = await createClient();
  const fetchChunk = (index: number) => {
    let query = supabase
      .from("sales")
      .select(
        "*, staff:profiles(id, name, emoji), customer:customers(id, name)",
        index === 0 ? { count: "exact" } : undefined
      )
      .eq("shop_id", shop.id)
      .gte("sale_date", from)
      .lte("sale_date", to)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(index * CHUNK, (index + 1) * CHUNK - 1);
    if (staffFilter !== "all") query = query.eq("staff_id", staffFilter);
    return query;
  };
  // 합계가 틀리지 않도록 기간 내 매출을 끝까지 나눠 읽는다
  const fetchSales = async () => {
    const first = await fetchChunk(0);
    const chunkCount = Math.ceil((first.count ?? 0) / CHUNK);
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, chunkCount - 1) }, (_, i) =>
        fetchChunk(i + 1)
      )
    );
    const results = [first, ...rest];
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(failed.error.message);
    return results.flatMap((r) => r.data ?? []);
  };

  const [sales, { data: staff }] = await Promise.all([
    fetchSales(),
    supabase
      .from("profiles")
      .select("*")
      .eq("shop_id", shop.id)
      .eq("is_active", true)
      .order("role"),
  ]);

  return (
    <>
      <RefreshIfStale renderedAt={nowMs()} />
      <SalesView
        sales={sales as unknown as SaleWithRelations[]}
        staff={(staff ?? []) as Profile[]}
        from={from}
        to={to}
        staffFilter={staffFilter}
      />
    </>
  );
}
