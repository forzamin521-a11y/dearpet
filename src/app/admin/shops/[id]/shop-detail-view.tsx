"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis } from "recharts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { ALIMTALK_KIND_LABEL } from "@/lib/constants";
import { monthRangeKst, shiftMonth } from "@/lib/time";
import type { ShopDetail } from "@/lib/data/admin";
import { ShopStatusBadge } from "../../shop-status-badge";
import { ShopSuspendControls } from "../../shop-suspend-controls";
import { ShopDeleteControl } from "../../shop-delete-control";

const KIND_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

const reservationChartConfig = {
  completed: { label: "완료", color: "var(--chart-4)" },
  canceled: { label: "취소", color: "var(--chart-2)" },
  no_show: { label: "노쇼", color: "var(--chart-3)" },
  other: { label: "진행 중", color: "var(--chart-1)" },
} satisfies ChartConfig;

const salesChartConfig = {
  total: { label: "매출", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function ShopDetailView({
  detail,
  month,
}: {
  detail: ShopDetail;
  month: string;
}) {
  const router = useRouter();
  const { label } = monthRangeKst(month);
  const { shop, staff, stats, alimtalkByKind, dailySales } = detail;

  const owner = staff.find((s) => s.role === "owner") ?? null;
  const staffCount = staff.filter((s) => s.role === "staff").length;

  const navigate = (m: string) =>
    router.push(`/admin/shops/${shop.id}?month=${m}`);

  const reservationChartData = useMemo(() => {
    const other = Math.max(
      0,
      stats.reservationsTotal -
        stats.reservationsCompleted -
        stats.reservationsCanceled -
        stats.reservationsNoShow
    );
    return [
      { key: "completed", name: "완료", value: stats.reservationsCompleted },
      { key: "canceled", name: "취소", value: stats.reservationsCanceled },
      { key: "no_show", name: "노쇼", value: stats.reservationsNoShow },
      { key: "other", name: "진행 중", value: other },
    ].filter((d) => d.value > 0);
  }, [stats]);

  const alimtalkChartData = useMemo(
    () =>
      alimtalkByKind.map((row, i) => ({
        key: row.kind,
        name: ALIMTALK_KIND_LABEL[row.kind] ?? row.kind,
        value: row.count,
        fill: KIND_COLORS[i % KIND_COLORS.length],
      })),
    [alimtalkByKind]
  );

  const salesChartData = useMemo(
    () =>
      dailySales.map((d) => ({
        date: `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}`,
        total: d.total,
      })),
    [dailySales]
  );

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
      <Link
        href="/admin/shops"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← 매장 관리로
      </Link>

      {/* 매장 헤더 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold">{shop.name}</h2>
            <ShopStatusBadge status={shop.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {shop.phone || "전화번호 없음"} · {shop.address || "주소 없음"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ShopSuspendControls
            shop={shop}
            ownerName={owner?.name ?? null}
            staffCount={staffCount}
            size="default"
          />
          <ShopDeleteControl
            shop={shop}
            ownerName={owner?.name ?? null}
            staffCount={staffCount}
            size="default"
          />
        </div>
      </div>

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
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">예약</p>
            <p className="text-xl font-bold">{stats.reservationsTotal}건</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">매출</p>
            <p className="text-xl font-bold">
              {stats.salesTotal.toLocaleString()}원
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">알림톡 발송</p>
            <p className="text-xl font-bold">{stats.alimtalkSent}건</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">알림톡 실패</p>
            <p
              className={`text-xl font-bold ${stats.alimtalkFailed > 0 ? "text-destructive" : ""}`}
            >
              {stats.alimtalkFailed}건
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 차트 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="mb-3 text-sm font-semibold">예약 현황</p>
            {reservationChartData.length === 0 ? (
              <EmptyChart />
            ) : (
              <ChartContainer
                config={reservationChartConfig}
                className="mx-auto h-52 w-full max-w-56"
              >
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                  <Pie
                    data={reservationChartData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={75}
                    strokeWidth={2}
                  >
                    {reservationChartData.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={`var(--color-${entry.key})`}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
            )}
            <ChartLegend
              items={reservationChartData.map((d) => ({
                name: d.name,
                value: d.value,
                color: `var(--color-${d.key})`,
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <p className="mb-3 text-sm font-semibold">알림톡 종류별 발송 (성공)</p>
            {alimtalkChartData.length === 0 ? (
              <EmptyChart />
            ) : (
              <ChartContainer
                config={{}}
                className="mx-auto h-52 w-full max-w-56"
              >
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                  <Pie
                    data={alimtalkChartData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={75}
                    strokeWidth={2}
                  >
                    {alimtalkChartData.map((entry) => (
                      <Cell key={entry.key} fill={entry.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
            )}
            <ChartLegend
              items={alimtalkChartData.map((d) => ({
                name: d.name,
                value: d.value,
                color: d.fill,
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <p className="mb-3 text-sm font-semibold">일별 매출 추이</p>
            {salesChartData.length === 0 ? (
              <EmptyChart />
            ) : (
              <ChartContainer config={salesChartConfig} className="h-52 w-full">
                <BarChart data={salesChartData}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    interval="preserveStartEnd"
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        formatter={(value) =>
                          `${Number(value).toLocaleString()}원`
                        }
                      />
                    }
                  />
                  <Bar dataKey="total" fill="var(--color-total)" radius={4} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 연동 계정 */}
      <Card className="shrink-0">
        <CardContent className="pt-6">
          <p className="mb-1 text-sm font-semibold">연동 계정 ({staff.length}명)</p>
          <p className="mb-3 text-xs text-muted-foreground">
            매장을 정지하면 아래 계정 전부 즉시 로그인이 차단됩니다.
          </p>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>이름</TableHead>
                  <TableHead>역할</TableHead>
                  <TableHead>전화번호</TableHead>
                  <TableHead>계정 사용</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staff.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="py-6 text-center text-muted-foreground"
                    >
                      연동된 계정이 없습니다.
                    </TableCell>
                  </TableRow>
                )}
                {staff.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">
                      {p.emoji} {p.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.role === "owner" ? "default" : "secondary"}>
                        {p.role === "owner" ? "관리자" : "실장"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {p.phone || "-"}
                    </TableCell>
                    <TableCell>
                      {p.is_active ? (
                        <span className="text-green-700">사용</span>
                      ) : (
                        <span className="text-muted-foreground">비활성</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function EmptyChart() {
  return (
    <p className="py-16 text-center text-sm text-muted-foreground">
      데이터가 없습니다.
    </p>
  );
}

function ChartLegend({
  items,
}: {
  items: Array<{ name: string; value: number; color: string }>;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1 text-xs">
      {items.map((item) => (
        <li key={item.name} className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            {item.name}
          </span>
          <span>{item.value}건</span>
        </li>
      ))}
    </ul>
  );
}
