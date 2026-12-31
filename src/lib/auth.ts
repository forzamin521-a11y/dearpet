import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile, Shop } from "@/lib/types";

export interface AuthContext {
  userId: string | null;
  profile: Profile | null;
  shop: Shop | null;
}

/**
 * 현재 로그인 사용자의 프로필과 매장을 가져온다.
 * - cache(): 한 요청 안에서 레이아웃과 페이지가 각각 호출해도 조회는 한 번만 한다.
 * - getClaims(): 토큰 서명을 서버에서 직접 검증해 인증 서버 왕복을 없앤다.
 */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims.sub;

  if (!userId) return { userId: null, profile: null, shop: null };

  const { data } = await supabase
    .from("profiles")
    .select("*, shop:shops!shop_id(*)")
    .eq("id", userId)
    .single();

  if (!data) return { userId, profile: null, shop: null };

  const { shop, ...profile } = data as unknown as Profile & {
    shop: Shop | null;
  };
  return { userId, profile, shop };
});

/** 실장 권한 체크 (owner/super_admin은 항상 허용) */
export function hasPermission(
  profile: Profile,
  perm: keyof Profile["permissions"]
): boolean {
  if (profile.role === "owner" || profile.role === "super_admin") return true;
  return Boolean(profile.permissions?.[perm]);
}
