import type { Metadata } from "next";
import { getShopsOverview } from "@/lib/data/admin";
import { currentMonthKst } from "@/lib/time";
import { OverviewView } from "./overview-view";

export const metadata: Metadata = { title: "슈퍼관리자 개요" };

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { month: monthParam } = await searchParams;
  const month = monthParam || currentMonthKst();

  const rows = await getShopsOverview(month);

  return <OverviewView rows={rows} month={month} />;
}
