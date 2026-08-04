"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ShopOverviewRow } from "@/lib/data/admin";
import { ShopStatusBadge } from "../shop-status-badge";
import { ShopSuspendControls } from "../shop-suspend-controls";
import { ShopDeleteControl } from "../shop-delete-control";

export function ShopsView({ rows }: { rows: ShopOverviewRow[] }) {
  const pending = rows.filter((r) => r.shop.status === "pending");
  const others = rows.filter((r) => r.shop.status !== "pending");

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
      {pending.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>승인 대기 ({pending.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {pending.map((row) => (
              <ShopRow key={row.shop.id} row={row} />
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>전체 매장 ({others.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {others.length === 0 && (
            <p className="text-sm text-muted-foreground">매장이 없습니다.</p>
          )}
          {others.map((row) => (
            <ShopRow key={row.shop.id} row={row} />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function ShopRow({ row }: { row: ShopOverviewRow }) {
  const router = useRouter();
  const { shop } = row;

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
      <Link
        href={`/admin/shops/${shop.id}`}
        className="min-w-0 flex-1 hover:opacity-80"
      >
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{shop.name}</p>
          <ShopStatusBadge status={shop.status} />
          {row.ownerName && (
            <span className="text-xs text-muted-foreground">
              원장 {row.ownerName}
            </span>
          )}
          {row.staffCount > 0 && (
            <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
              <Users className="size-3" /> 실장 {row.staffCount}명
            </span>
          )}
        </div>
        <p className="truncate text-sm text-muted-foreground">
          {shop.phone || "전화번호 없음"} · {shop.address || "주소 없음"}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          이번 달 예약 {row.stats.reservationsTotal}건 · 매출{" "}
          {row.stats.salesTotal.toLocaleString()}원 · 알림톡{" "}
          {row.stats.alimtalkSent}건
        </p>
      </Link>
      <div className="flex shrink-0 gap-2">
        <ShopSuspendControls
          shop={shop}
          ownerName={row.ownerName}
          staffCount={row.staffCount}
        />
        <ShopDeleteControl
          shop={shop}
          ownerName={row.ownerName}
          staffCount={row.staffCount}
          onDeleted={() => router.refresh()}
        />
      </div>
    </div>
  );
}
