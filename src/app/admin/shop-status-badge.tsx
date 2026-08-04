import { Badge } from "@/components/ui/badge";
import type { ShopStatus } from "@/lib/types";

const STATUS_BADGE: Record<ShopStatus, { label: string; className: string }> = {
  pending: { label: "승인 대기", className: "bg-yellow-100 text-yellow-800" },
  approved: { label: "운영 중", className: "bg-green-100 text-green-800" },
  suspended: { label: "정지", className: "bg-red-100 text-red-800" },
};

export function ShopStatusBadge({ status }: { status: ShopStatus }) {
  const badge = STATUS_BADGE[status];
  return (
    <Badge variant="secondary" className={badge.className}>
      {badge.label}
    </Badge>
  );
}
