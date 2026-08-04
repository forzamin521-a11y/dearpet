"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth";
import type { ActionResult } from "./auth";

/** 매장관리자 + 승인된 매장인지 확인 */
async function requireApprovedOwner() {
  const ctx = await getAuthContext();
  if (
    !ctx.profile ||
    !ctx.shop ||
    ctx.profile.role !== "owner" ||
    ctx.shop.status !== "approved"
  ) {
    return null;
  }
  return ctx;
}

/**
 * 기본 서비스/판매상품/알림톡/동의서를 세팅한다.
 * seed_shop_defaults는 멱등적이라(이미 있으면 건너뜀) 여러 번 호출해도 안전하다.
 */
export async function applyDefaultSetup(): Promise<ActionResult> {
  const ctx = await requireApprovedOwner();
  if (!ctx) return { ok: false, error: "권한이 없습니다." };

  const admin = createAdminClient();
  const { error } = await admin.rpc("seed_shop_defaults", {
    p_shop_id: ctx.shop!.id,
  });
  if (error) return { ok: false, error: "기본값 설정에 실패했습니다." };

  revalidatePath("/settings/products");
  revalidatePath("/settings/sale-products");
  revalidatePath("/settings/consent");
  revalidatePath("/settings/alimtalk");
  return { ok: true };
}

/**
 * 설정 마법사 완료(또는 건너뛰기) 처리.
 * 기본값이 아직 적용되지 않았을 수도 있으니 한 번 더 멱등 적용한 뒤 완료 플래그를 켠다.
 */
export async function completeOnboarding(): Promise<ActionResult> {
  const ctx = await requireApprovedOwner();
  if (!ctx) return { ok: false, error: "권한이 없습니다." };

  const admin = createAdminClient();
  const { error: seedError } = await admin.rpc("seed_shop_defaults", {
    p_shop_id: ctx.shop!.id,
  });
  if (seedError) return { ok: false, error: "기본값 설정에 실패했습니다." };

  const { error } = await admin
    .from("shops")
    .update({ onboarded: true })
    .eq("id", ctx.shop!.id);
  if (error) return { ok: false, error: "완료 처리에 실패했습니다." };

  revalidatePath("/", "layout");
  return { ok: true };
}
