import Link from "next/link";

/**
 * 주요 화면의 데이터를 접속 직후 백그라운드에서 미리 받아 둔다.
 * 모바일에서는 사이드바가 닫혀 있으면 메뉴 링크가 화면에 없어 프리페치가 되지 않으므로,
 * 눈에 보이지 않는 링크를 항상 화면 안에 둔다. (프리페치는 프로덕션 빌드에서만 동작)
 */
export function RoutePrefetcher({ canStats }: { canStats: boolean }) {
  const hrefs = ["/reservations", "/customers", ...(canStats ? ["/sales"] : [])];
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 size-px overflow-hidden opacity-0"
    >
      {hrefs.map((href) => (
        <Link
          key={href}
          href={href}
          prefetch
          tabIndex={-1}
          className="absolute inset-0"
        />
      ))}
    </div>
  );
}
