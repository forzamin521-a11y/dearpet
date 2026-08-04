import type { Metadata } from "next";
import { getShopsOverview } from "@/lib/data/admin";
import { currentMonthKst } from "@/lib/time";
import { ShopsView } from "./shops-view";

export const metadata: Metadata = { title: "매장 관리" };

export default async function AdminShopsPage() {
  const rows = await getShopsOverview(currentMonthKst());
  return <ShopsView rows={rows} />;
}
