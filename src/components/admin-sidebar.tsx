"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeyRound, LayoutDashboard, LogOut, Store } from "lucide-react";
import { logout } from "@/lib/actions/auth";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export function AdminSidebar({ name }: { name: string }) {
  const pathname = usePathname();
  // 모바일에서는 메뉴를 누르면 덮고 있던 사이드바를 바로 닫는다
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);

  const items = [
    { title: "개요", href: "/admin/overview", icon: LayoutDashboard },
    { title: "매장 관리", href: "/admin/shops", icon: Store },
  ];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5 group-data-[collapsible=icon]:justify-center">
          <span className="text-xl">🐩</span>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-bold text-primary">DearPet</p>
            <p className="truncate text-xs text-muted-foreground">슈퍼관리자</p>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-2">
              {items.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname.startsWith(item.href)}
                    tooltip={item.title}
                    className="h-10"
                  >
                    <Link href={item.href} onClick={closeMobile}>
                      <item.icon />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu className="gap-1.5">
          <SidebarMenuItem>
            <div className="flex items-center gap-2 px-2 py-1 text-sm group-data-[collapsible=icon]:hidden">
              <span>👑</span>
              <span className="truncate font-medium">{name}</span>
            </div>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={pathname.startsWith("/admin/account")}
              tooltip="비밀번호 변경"
            >
              <Link href="/admin/account" onClick={closeMobile}>
                <KeyRound />
                <span>비밀번호 변경</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={() => logout()} tooltip="로그아웃">
              <LogOut />
              <span>로그아웃</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
