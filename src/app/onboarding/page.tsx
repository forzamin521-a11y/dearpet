import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth";
import type { ConsentForm, SaleProduct, SaleProductCategory, Service } from "@/lib/types";
import { OnboardingWizard } from "./onboarding-wizard";

export const metadata: Metadata = { title: "매장 설정 마법사" };

export default async function OnboardingPage() {
  const { shop } = await getAuthContext();
  const supabase = await createClient();

  const [servicesRes, categoriesRes, productsRes, staffRes, depositRes, consentRes] =
    await Promise.all([
      supabase
        .from("services")
        .select("*")
        .eq("shop_id", shop!.id)
        .order("sort_order")
        .order("created_at"),
      supabase
        .from("sale_product_categories")
        .select("*")
        .eq("shop_id", shop!.id)
        .order("sort_order")
        .order("created_at"),
      supabase
        .from("sale_products")
        .select("*")
        .eq("shop_id", shop!.id)
        .order("sort_order")
        .order("created_at"),
      supabase
        .from("profiles")
        .select("id, name, emoji")
        .eq("shop_id", shop!.id)
        .eq("is_active", true)
        .order("created_at"),
      supabase
        .from("alimtalk_templates")
        .select("variables")
        .eq("shop_id", shop!.id)
        .eq("kind", "deposit")
        .maybeSingle(),
      supabase
        .from("consent_forms")
        .select("*")
        .eq("shop_id", shop!.id)
        .order("sort_order")
        .order("created_at"),
    ]);

  const depositVars =
    (depositRes.data?.variables as Record<string, string> | null) ?? null;

  return (
    <OnboardingWizard
      shop={shop!}
      services={(servicesRes.data ?? []) as Service[]}
      saleCategories={(categoriesRes.data ?? []) as SaleProductCategory[]}
      saleProducts={(productsRes.data ?? []) as SaleProduct[]}
      staff={
        (staffRes.data ?? []) as Array<{ id: string; name: string; emoji: string }>
      }
      depositVars={{
        bankAccount: depositVars?.bankAccount ?? "",
        depositAmount: depositVars?.depositAmount ?? "20,000원",
        depositPolicy:
          depositVars?.depositPolicy ??
          "* 상담 후 30분 이내 입금주셔야 예약이 확정됩니다.\n* 당일 예약 변경, 취소시 예약금 환불이 불가합니다.\n* 예약시간 20분 경과시 자동 취소되며, 예약금 환불이 불가합니다.\n* 미용비 결제는 예약금 차감 후 결제됩니다.",
      }}
      consentForms={(consentRes.data ?? []) as ConsentForm[]}
    />
  );
}
