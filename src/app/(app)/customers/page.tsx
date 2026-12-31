import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth";
import type { Customer, Pet } from "@/lib/types";
import { RefreshIfStale } from "@/components/refresh-if-stale";
import { nowMs } from "@/lib/time";
import { CustomersView } from "./customers-view";

export const metadata: Metadata = { title: "고객 관리" };

export const PAGE_SIZE = 30;

export type CustomerFilter = "all" | "frequent" | "inactive";

/** list_customers RPC 결과 1행 — 고객 + 반려동물 + 방문 통계 */
export type CustomerWithPets = Customer & {
  pets: Pet[];
  completed_count: number;
  canceled_count: number;
  no_show_count: number;
  last_visit_date: string | null;
};

export type VisitCounts = {
  completed: number;
  canceled: number;
  no_show: number;
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    filter?: string;
    months?: string;
    page?: string;
  }>;
}) {
  const { shop } = await getAuthContext();
  if (!shop) redirect("/pending");

  const { q, filter, months, page } = await searchParams;
  const currentPage = Math.max(1, Number(page) || 1);
  const inactiveMonths = Math.max(1, Number(months) || 3);
  const activeFilter: CustomerFilter =
    filter === "frequent" || filter === "inactive" ? filter : "all";

  const supabase = await createClient();
  const { data } = await supabase.rpc("list_customers", {
    p_shop_id: shop.id,
    p_search: q?.trim() || null,
    p_filter: activeFilter,
    p_inactive_months: inactiveMonths,
    p_limit: PAGE_SIZE,
    p_offset: (currentPage - 1) * PAGE_SIZE,
  });

  const customers = (data ?? []) as unknown as (CustomerWithPets & {
    total_count: number;
  })[];
  const total = Number(customers[0]?.total_count ?? 0);

  return (
    <>
      <RefreshIfStale renderedAt={nowMs()} />
      <CustomersView
        customers={customers}
        total={total}
        page={currentPage}
        pageSize={PAGE_SIZE}
        initialQuery={q ?? ""}
        initialFilter={activeFilter}
        initialMonths={inactiveMonths}
      />
    </>
  );
}
