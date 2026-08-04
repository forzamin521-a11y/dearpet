import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";

export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId, profile, shop } = await getAuthContext();

  if (!userId) redirect("/login");
  if (profile?.role === "super_admin") redirect("/admin");
  if (!profile || !shop) redirect("/pending");
  if (shop.status !== "approved") redirect("/pending");
  // 설정 마법사는 매장관리자 전용. 실장 계정은 캘린더로 보낸다.
  if (profile.role !== "owner") redirect("/reservations");

  return (
    <main className="flex min-h-svh flex-col bg-secondary/40">{children}</main>
  );
}
