import { Skeleton } from "@/components/ui/skeleton";

/** 메뉴를 누른 즉시 보이는 로딩 화면 */
export default function AppLoading() {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6" aria-busy="true">
      <Skeleton className="h-9 w-full max-w-sm" />
      <Skeleton className="h-4 w-32" />
      <div className="space-y-2 rounded-xl border bg-card p-4">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}
