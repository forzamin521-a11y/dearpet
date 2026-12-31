import { redirect } from "next/navigation";
import { getAuthContext, hasPermission } from "@/lib/auth";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppSidebar } from "@/components/app-sidebar";
import { RoutePrefetcher } from "@/components/route-prefetcher";
import { AppHeader } from "@/components/app-header";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId, profile, shop } = await getAuthContext();

  if (!userId) redirect("/login");
  if (profile?.role === "super_admin") redirect("/admin");
  if (!profile || !shop) redirect("/pending");
  if (shop.status !== "approved") redirect("/pending");

  const canStats = hasPermission(profile, "stats");
  const isOwner = profile.role === "owner";

  // 승인 후 매장관리자의 첫 로그인이면 설정 마법사부터 보여준다.
  if (isOwner && !shop.onboarded) redirect("/onboarding");

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar
          shopName={shop.name}
          userName={profile.name}
          userEmoji={profile.emoji}
          canStats={canStats}
          isOwner={isOwner}
        />
        <SidebarInset className="flex min-h-svh min-w-0 flex-col overflow-hidden">
          <AppHeader />
          <RoutePrefetcher canStats={canStats} />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
