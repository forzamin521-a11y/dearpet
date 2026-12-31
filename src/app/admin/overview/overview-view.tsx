"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChevronLeft, ChevronRight, MessageCircle, Receipt, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { monthRangeKst, shiftMonth } from "@/lib/time";
import type { ShopOverviewRow } from "@/lib/data/admin";
import { ShopStatusBadge } from "../shop-status-badge";

const chartConfig = {
  revenue: { label: "매출", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function OverviewView({
  rows,
  month,
}: {
  rows: ShopOverviewRow[];
  month: string;
}) {
  const router = useRouter();
  const { label } = monthRangeKst(month);

  const navigate = (m: string) => router.push(`/admin/overview?month=${m}`);

  const counts = useMemo(() => {
    const approved = rows.filter((r) => r.shop.status === "approved").length;
    const pending = rows.filter((r) => r.shop.status === "pending").length;
    const suspended = rows.filter((r) => r.shop.status === "suspended").length;
    return { approved, pending, suspended, total: rows.length };
  }, [rows]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          sales: acc.sales + r.stats.salesTotal,
          reservations: acc.reservations + r.stats.reservationsTotal,
          alimtalkSent: acc.alimtalkSent + r.stats.alimtalkSent,
          alimtalkFailed: acc.alimtalkFailed + r.stats.alimtalkFailed,
        }),
        { sales: 0, reservations: 0, alimtalkSent: 0, alimtalkFailed: 0 }
      ),
    [rows]
  );

  const chartData = useMemo(
    () =>
      [...rows]
        .filter((r) => r.shop.status === "approved")
        .sort((a, b) => b.stats.salesTotal - a.stats.salesTotal)
        .slice(0, 8)
        .map((r) => ({
          name:
            r.shop.name.length > 6 ? `${r.shop.name.slice(0, 6)}…` : r.shop.name,
          revenue: r.stats.salesTotal,
        }))
        .reverse(),
    [rows]
  );

  const sortedRows = useMemo(
    () =>
      [...rows].sort((a, b) => {
        const order = { pending: 0, approved: 1, suspended: 2 };
        return (
          order[a.shop.status] - order[b.shop.status] ||
          b.stats.salesTotal - a.stats.salesTotal
        );
      }),
    [rows]
  );

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
      {/* 월 선택 */}
      <div className="flex items-center gap-1">
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={() => navigate(shiftMonth(month, -1))}
        >
          <ChevronLeft />
        </Button>
        <span className="min-w-24 text-center font-semibold">{label}</span>
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={() => navigate(shiftMonth(month, 1))}
        >
          <ChevronRight />
        </Button>
      </div>

      {/* KPI 카드 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 pt-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Store className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">전체 매장</p>
              <p className="text-xl font-bold">{counts.total}곳</p>
              <p className="truncate text-xs text-muted-foreground">
                운영 {counts.approved} · 대기 {counts.pending} · 정지{" "}
                {counts.suspended}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 pt-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Receipt className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{label} 총 매출</p>
              <p className="text-xl font-bold">
                {totals.sales.toLocaleString()}원
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 pt-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              📅
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{label} 총 예약</p>
              <p className="text-xl font-bold">{totals.reservations}건</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 pt-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <MessageCircle className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{label} 알림톡 발송</p>
              <p className="text-xl font-bold">{totals.alimtalkSent}건</p>
              {totals.alimtalkFailed > 0 && (
                <p className="text-xs text-destructive">
                  실패 {totals.alimtalkFailed}건
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 매장별 매출 차트 */}
      <Card className="shrink-0">
        <CardContent className="pt-6">
          <p className="mb-3 text-sm font-semibold">
            매장별 매출 TOP {chartData.length} ({label})
          </p>
          {chartData.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              이번 달 매출이 있는 운영 중 매장이 없습니다.
            </p>
          ) : (
            <ChartContainer
              config={chartConfig}
              className="h-64 w-full"
              initialDimension={{ width: 600, height: 256 }}
            >
              <BarChart data={chartData} layout="vertical" margin={{ left: 8 }}>
                <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={72}
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(value) => `${Number(value).toLocaleString()}원`}
                    />
                  }
                />
                <Bar
                  dataKey="revenue"
                  fill="var(--color-revenue)"
                  radius={[0, 6, 6, 0]}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      {/* 매장별 상세 테이블 */}
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>매장명</TableHead>
              <TableHead>상태</TableHead>
              <TableHead className="text-right">실장</TableHead>
              <TableHead className="text-right">예약</TableHead>
              <TableHead className="text-right">완료/취소/노쇼</TableHead>
              <TableHead className="text-right">매출</TableHead>
              <TableHead className="text-right">알림톡</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  등록된 매장이 없습니다.
                </TableCell>
              </TableRow>
            )}
            {sortedRows.map((row) => (
              <TableRow
                key={row.shop.id}
                className="cursor-pointer"
                onClick={() =>
                  router.push(`/admin/shops/${row.shop.id}?month=${month}`)
                }
              >
                <TableCell className="font-medium">{row.shop.name}</TableCell>
                <TableCell>
                  <ShopStatusBadge status={row.shop.status} />
                </TableCell>
                <TableCell className="text-right">{row.staffCount}명</TableCell>
                <TableCell className="text-right">
                  {row.stats.reservationsTotal}건
                </TableCell>
                <TableCell className="text-right text-xs text-muted-foreground">
                  {row.stats.reservationsCompleted}/
                  {row.stats.reservationsCanceled}/
                  {row.stats.reservationsNoShow}
                </TableCell>
                <TableCell className="text-right">
                  {row.stats.salesTotal.toLocaleString()}원
                </TableCell>
                <TableCell className="text-right">
                  {row.stats.alimtalkSent}건
                  {row.stats.alimtalkFailed > 0 && (
                    <span className="ml-1 text-destructive">
                      (실패 {row.stats.alimtalkFailed})
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
