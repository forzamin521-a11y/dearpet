import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AdminSidebar } from "@/components/admin-sidebar";
import { AdminHeader } from "@/components/admin-header";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId, profile } = await getAuthContext();

  if (!userId) redirect("/login");
  if (profile?.role !== "super_admin") redirect("/reservations");

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AdminSidebar name={profile.name} />
        <SidebarInset className="flex min-h-svh flex-col">
          <AdminHeader />
          <div className="flex flex-1 flex-col overflow-hidden">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
