import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getShopDetail } from "@/lib/data/admin";
import { currentMonthKst } from "@/lib/time";
import { ShopDetailView } from "./shop-detail-view";

export const metadata: Metadata = { title: "매장 상세" };

export default async function AdminShopDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { id } = await params;
  const { month: monthParam } = await searchParams;
  const month = monthParam || currentMonthKst();

  const detail = await getShopDetail(id, month);
  if (!detail) notFound();

  return <ShopDetailView detail={detail} month={month} />;
}
