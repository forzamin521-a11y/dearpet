"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthContext, hasPermission } from "@/lib/auth";
import { sendAlimtalk, type AlimtalkContext } from "@/lib/messaging/send";
import { permissionsForStatus, STATUS_ALIMTALK } from "@/lib/constants";
import { getAppUrl } from "@/lib/site";
import { formatPhoneNumber } from "@/lib/phone";
import type { ActionResult } from "./auth";
import type { AlimtalkKind, ReservationStatus, SaleItem } from "@/lib/types";

export interface ReservationPetInput {
  petId: string;
  serviceId: string | null;
}

export interface ReservationInput {
  customerId: string;
  staffId: string | null;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  memo: string;
  pets: ReservationPetInput[];
  alimtalkKinds: AlimtalkKind[]; // 선택 발송 (basic/senior/consent/deposit)
  consentFormId: string | null; // consent 발송 시 사용할 동의서
}

export interface PaymentInput {
  cash: number;
  card: number;
  transfer: number;
}

async function requireShop() {
  const ctx = await getAuthContext();
  if (!ctx.profile || !ctx.shop) return null;
  return ctx;
}

/** 알림톡 컨텍스트 구성용 예약 조회 */
async function loadAlimtalkContext(
  reservationId: string
): Promise<AlimtalkContext | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("reservations")
    .select(
      `id, shop_id, date, start_time,
       shop:shops(id, name, phone),
       customer:customers(id, name, phones, alimtalk_opt_in),
       reservation_pets(pet:pets(name))`
    )
    .eq("id", reservationId)
    .single();

  if (!data?.customer || !data.shop) return null;
  const customer = data.customer as unknown as {
    id: string;
    name: string;
    phones: string[];
    alimtalk_opt_in: boolean;
  };
  if (!customer.alimtalk_opt_in) return null;

  const shop = data.shop as unknown as { id: string; name: string; phone: string };
  const pets = (data.reservation_pets ?? []) as unknown as Array<{
    pet: { name: string } | null;
  }>;

  return {
    shop,
    reservationId: data.id,
    customerId: customer.id,
    customerName: customer.name,
    phone: customer.phones[0] ?? null,
    petNames: pets.map((p) => p.pet?.name).filter(Boolean) as string[],
    date: data.date,
    startTime: String(data.start_time).slice(0, 5),
  };
}

export async function createReservation(
  input: ReservationInput
): Promise<ActionResult & { reservationId?: string }> {
  const ctx = await requireShop();
  if (!ctx) return { ok: false, error: "로그인이 필요합니다." };
  if (!hasPermission(ctx.profile!, "create")) {
    return { ok: false, error: "예약 등록 권한이 없습니다." };
  }
  if (input.pets.length === 0) {
    return { ok: false, error: "미용견을 1마리 이상 선택해 주세요." };
  }

  const supabase = await createClient();
  const { data: reservation, error } = await supabase
    .from("reservations")
    .insert({
      shop_id: ctx.shop!.id,
      customer_id: input.customerId,
      staff_id: input.staffId,
      date: input.date,
      start_time: input.startTime,
      end_time: input.endTime,
      memo: input.memo,
      status: "reserved",
      created_by: ctx.profile!.id,
    })
    .select("id")
    .single();

  if (error || !reservation) {
    return { ok: false, error: "예약 등록에 실패했습니다." };
  }

  const { error: petsError } = await supabase.from("reservation_pets").insert(
    input.pets.map((p) => ({
      reservation_id: reservation.id,
      pet_id: p.petId,
      service_id: p.serviceId,
    }))
  );
  if (petsError) {
    await supabase.from("reservations").delete().eq("id", reservation.id);
    return { ok: false, error: "예약 상세 저장에 실패했습니다." };
  }

  // 선택 발송 알림톡 — 카카오 릴레이 네트워크 왕복 때문에 응답이 늦어지지 않도록
  // 예약 저장 완료 응답을 먼저 보내고, 발송 자체는 백그라운드에서 처리한다.
  after(async () => {
    try {
      const alimtalkCtx = await loadAlimtalkContext(reservation.id);
      if (!alimtalkCtx) return;

      // 기본/예약금 안내는 예약 모달에서 매장이 직접 선택한 것만 나간다 (자동발송 없음).
      for (const kind of input.alimtalkKinds) {
        if (kind === "consent") {
          if (!input.consentFormId) continue;
          const link = await createConsentSubmission(
            ctx.shop!.id,
            input.consentFormId,
            input.customerId,
            input.pets[0]?.petId ?? null,
            reservation.id
          );
          await sendAlimtalk(kind, { ...alimtalkCtx, consentLink: link ?? "" });
        } else {
          await sendAlimtalk(kind, alimtalkCtx);
        }
      }
    } catch (e) {
      console.error("[alimtalk] 예약 알림톡 백그라운드 발송 실패:", e);
    }
  });

  revalidatePath("/reservations");
  return { ok: true, reservationId: reservation.id };
}

/** 신규 고객 + 반려동물을 만들면서 바로 예약까지 생성 */
export async function createReservationWithNewCustomer(
  customer: { name: string; phone: string; memo: string },
  pets: Array<{
    name: string;
    breed: string;
    weight_kg: number | null;
    age_years: number | null;
  }>,
  base: Omit<ReservationInput, "customerId" | "pets">,
  petServices: Array<{ serviceId: string | null }>
): Promise<ActionResult & { reservationId?: string }> {
  const ctx = await requireShop();
  if (!ctx) return { ok: false, error: "로그인이 필요합니다." };
  if (!hasPermission(ctx.profile!, "create")) {
    return { ok: false, error: "예약 등록 권한이 없습니다." };
  }
  const validPets = pets.filter((p) => p.name.trim());
  if (validPets.length === 0) {
    return { ok: false, error: "반려동물을 1마리 이상 입력해 주세요." };
  }

  const supabase = await createClient();
  const { data: newCustomer, error: customerError } = await supabase
    .from("customers")
    .insert({
      shop_id: ctx.shop!.id,
      name: customer.name.trim(),
      phones: customer.phone.trim() ? [formatPhoneNumber(customer.phone.trim())] : [],
      memo: customer.memo,
    })
    .select("id")
    .single();
  if (customerError || !newCustomer) {
    return { ok: false, error: "고객 등록에 실패했습니다." };
  }

  const { data: newPets, error: petsError } = await supabase
    .from("pets")
    .insert(
      validPets.map((p) => ({
        shop_id: ctx.shop!.id,
        customer_id: newCustomer.id,
        name: p.name.trim(),
        breed: p.breed,
        weight_kg: p.weight_kg,
        age_years: p.age_years,
      }))
    )
    .select("id");
  if (petsError || !newPets) {
    return { ok: false, error: "반려동물 등록에 실패했습니다." };
  }

  return createReservation({
    ...base,
    customerId: newCustomer.id,
    pets: newPets.map((pet, i) => ({
      petId: pet.id,
      serviceId: petServices[i]?.serviceId ?? null,
    })),
  });
}

// ---------------- 고객 미용 이력 ----------------

export interface HistoryServiceItem {
  petId: string | null;
  petName: string;
  serviceId: string | null;
  /** 예: "🐶전체미용" (구 데이터는 "전체미용 · 소형견" 형태) */
  serviceLabel: string | null;
  price: number | null;
}

export interface CustomerHistoryEntry {
  reservationId: string;
  date: string;
  status: string;
  memo: string;
  items: HistoryServiceItem[];
}

/** 예약 모달 "최근 기록 보기" — 고객의 지난 예약(서비스/메모) 최근 10건 */
export async function getCustomerGroomingHistory(
  customerId: string
): Promise<CustomerHistoryEntry[]> {
  const ctx = await requireShop();
  if (!ctx) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("reservations")
    .select(
      `id, date, status, memo,
       reservation_pets(pet_id, service_id, price,
         pet:pets(name),
         service:services(name, emoji),
         option:product_options(name, product:grooming_products(name, emoji)))`
    )
    .eq("shop_id", ctx.shop!.id)
    .eq("customer_id", customerId)
    .neq("status", "deleted")
    .order("date", { ascending: false })
    .order("start_time", { ascending: false })
    .limit(10);

  type Row = {
    id: string;
    date: string;
    status: string;
    memo: string;
    reservation_pets: Array<{
      pet_id: string | null;
      service_id: string | null;
      price: number | null;
      pet: { name: string } | null;
      service: { name: string; emoji: string } | null;
      option: {
        name: string;
        product: { name: string; emoji: string } | null;
      } | null;
    }>;
  };

  return ((data ?? []) as unknown as Row[]).map((r) => ({
    reservationId: r.id,
    date: r.date,
    status: r.status,
    memo: r.memo,
    items: (r.reservation_pets ?? []).map((rp) => ({
      petId: rp.pet_id,
      petName: rp.pet?.name ?? "(삭제된 반려동물)",
      serviceId: rp.service_id,
      serviceLabel: rp.service
        ? `${rp.service.emoji}${rp.service.name}`
        : rp.option
          ? `${rp.option.product?.emoji ?? ""}${rp.option.product?.name ?? ""} · ${rp.option.name}`
          : null,
      price: rp.price,
    })),
  }));
}

export interface CustomerSaleEntry {
  id: string;
  reservationId: string | null;
  date: string;
  total: number;
  /** 매출 담당자 (예: "원장님🩷") */
  staffLabel: string | null;
  items: SaleItem[];
  memo: string;
}

/** 예약 상세에 보여줄 고객 기록: 이전 방문 + 매출 내역(통계 권한이 있을 때만, 최근 30건) */
export async function getCustomerRecords(customerId: string): Promise<{
  visits: CustomerHistoryEntry[];
  sales: CustomerSaleEntry[];
  salesCount: number;
}> {
  const ctx = await requireShop();
  if (!ctx) return { visits: [], sales: [], salesCount: 0 };

  const supabase = await createClient();
  const [visits, salesRes] = await Promise.all([
    getCustomerGroomingHistory(customerId),
    hasPermission(ctx.profile!, "stats")
      ? supabase
          .from("sales")
          .select(
            "id, reservation_id, sale_date, total_amount, items, memo, staff:profiles(name, emoji)",
            { count: "exact" }
          )
          .eq("shop_id", ctx.shop!.id)
          .eq("customer_id", customerId)
          .order("sale_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(30)
      : null,
  ]);
  if (salesRes?.error) throw new Error("매출 내역 조회 실패");

  return {
    visits,
    sales: (salesRes?.data ?? []).map((s) => {
      const staff = s.staff as unknown as { name: string; emoji: string } | null;
      return {
        id: s.id,
        reservationId: s.reservation_id,
        date: s.sale_date,
        total: s.total_amount,
        staffLabel: staff ? `${staff.name}${staff.emoji}` : null,
        items: (s.items ?? []) as SaleItem[],
        memo: s.memo ?? "",
      };
    }),
    salesCount: salesRes?.count ?? 0,
  };
}

/** 동의서 제출 건 생성 후 서명 링크 반환 */
async function createConsentSubmission(
  shopId: string,
  consentFormId: string,
  customerId: string,
  petId: string | null,
  reservationId: string
): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("consent_submissions")
    .insert({
      shop_id: shopId,
      consent_form_id: consentFormId,
      customer_id: customerId,
      pet_id: petId,
      reservation_id: reservationId,
    })
    .select("token")
    .single();

  if (!data) return null;
  return `${getAppUrl()}/consent/${data.token}`;
}

export async function updateReservation(
  reservationId: string,
  input: ReservationInput,
  options: { notifyChange?: boolean } = {}
): Promise<ActionResult> {
  const ctx = await requireShop();
  if (!ctx) return { ok: false, error: "로그인이 필요합니다." };
  if (!hasPermission(ctx.profile!, "update")) {
    return { ok: false, error: "예약 변경 권한이 없습니다." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("reservations")
    .update({
      customer_id: input.customerId,
      staff_id: input.staffId,
      date: input.date,
      start_time: input.startTime,
      end_time: input.endTime,
      memo: input.memo,
    })
    .eq("id", reservationId)
    .eq("shop_id", ctx.shop!.id);
  if (error) return { ok: false, error: "예약 변경에 실패했습니다." };

  // 미용견/상품 재구성
  await supabase
    .from("reservation_pets")
    .delete()
    .eq("reservation_id", reservationId);
  const { error: petsError } = await supabase.from("reservation_pets").insert(
    input.pets.map((p) => ({
      reservation_id: reservationId,
      pet_id: p.petId,
      service_id: p.serviceId,
    }))
  );
  if (petsError) return { ok: false, error: "예약 상세 저장에 실패했습니다." };

  if (options.notifyChange) {
    after(async () => {
      try {
        const alimtalkCtx = await loadAlimtalkContext(reservationId);
        if (alimtalkCtx) {
          await sendAlimtalk("change", alimtalkCtx, { onlyIfEnabled: true });
        }
      } catch (e) {
        console.error("[alimtalk] 예약 변경 알림톡 백그라운드 발송 실패:", e);
      }
    });
  }

  revalidatePath("/reservations");
  return { ok: true };
}

/** 매출 등록 상세 (판매 상품 선택 내역 + 매출 담당자) */
export interface SaleDetailInput {
  items: SaleItem[];
  staffId: string | null;
}

export async function updateReservationStatus(
  reservationId: string,
  status: ReservationStatus,
  payment?: PaymentInput,
  saleDetail?: SaleDetailInput
): Promise<ActionResult> {
  const ctx = await requireShop();
  if (!ctx) return { ok: false, error: "로그인이 필요합니다." };

  const profile = ctx.profile!;
  if (!permissionsForStatus(status).some((perm) => hasPermission(profile, perm))) {
    return { ok: false, error: "해당 상태로 변경할 권한이 없습니다." };
  }

  // DB 정책(RLS)은 예약 행 수정을 "변경/취소" 권한에만 허용한다. 등록 권한만 있는 직원도
  // 상태는 바꿀 수 있어야 하므로, 위에서 권한을 확인한 뒤 자기 매장 예약의 상태만 관리자 키로 바꾼다.
  const { data: updated, error } = await createAdminClient()
    .from("reservations")
    .update({
      status,
      // 이관한 예약도 여기서 처리하기 시작하면 일반 예약으로 취급한다
      // (완료·취소 후에도 캘린더에 계속 보이도록)
      ...(status !== "reserved" && { imported: false }),
    })
    .eq("id", reservationId)
    .eq("shop_id", ctx.shop!.id)
    .select("id");
  if (error || updated.length === 0) {
    return { ok: false, error: "상태 변경에 실패했습니다." };
  }

  // 완료 → 매출 자동 등록
  if (status === "completed" && payment) {
    const saleResult = await createSaleFromReservation(
      reservationId,
      payment,
      saleDetail
    );
    if (!saleResult.ok) return saleResult;
  }

  // 상황별 자동 알림톡 (설정에서 사용으로 켜둔 것만) — 응답을 기다리게 하지 않는다.
  const autoKind = STATUS_ALIMTALK[status];
  if (autoKind) {
    after(async () => {
      try {
        const alimtalkCtx = await loadAlimtalkContext(reservationId);
        if (alimtalkCtx) {
          await sendAlimtalk(autoKind, alimtalkCtx, { onlyIfEnabled: true });
        }
      } catch (e) {
        console.error("[alimtalk] 상태변경 알림톡 백그라운드 발송 실패:", e);
      }
    });
  }

  revalidatePath("/reservations");
  revalidatePath("/sales");
  return { ok: true };
}

/**
 * 예약에서 매출 생성 (이미 있으면 건너뜀).
 * 금액은 완료 시 입력받은 결제 금액(현금+카드+이체 합)을 사용한다.
 * saleDetail(판매 상품 선택 내역 + 담당자)이 있으면 그대로 기록하고,
 * 없으면 예약의 서비스/담당자 정보로 구성한다(구 방식).
 */
async function createSaleFromReservation(
  reservationId: string,
  payment: PaymentInput,
  saleDetail?: SaleDetailInput
): Promise<ActionResult> {
  const admin = createAdminClient();

  // 서로 무관한 조회라 병렬로 실행해 응답 시간을 줄인다.
  const [{ data: existing }, { data: reservation }] = await Promise.all([
    admin.from("sales").select("id").eq("reservation_id", reservationId).maybeSingle(),
    admin
      .from("reservations")
      .select(
        `id, shop_id, customer_id, staff_id, date,
         reservation_pets(
           pet:pets(name),
           service:services(name, emoji),
           option:product_options(name, product:grooming_products(name))
         )`
      )
      .eq("id", reservationId)
      .single(),
  ]);
  if (existing) return { ok: false, error: "이미 매출이 등록된 예약입니다." };
  if (!reservation) return { ok: false, error: "예약을 찾을 수 없습니다." };

  const pets = (reservation.reservation_pets ?? []) as unknown as Array<{
    pet: { name: string } | null;
    service: { name: string; emoji: string } | null;
    option: { name: string; product: { name: string } | null } | null;
  }>;

  const total = payment.cash + payment.card + payment.transfer;
  if (total <= 0) return { ok: false, error: "결제 금액을 입력해 주세요." };

  // 판매 상품 선택 내역이 있으면 그대로, 없으면 예약 서비스로 구성(총액을 첫 항목에 기재)
  const items: SaleItem[] =
    saleDetail && saleDetail.items.length > 0
      ? saleDetail.items
      : pets.map((p, i) => ({
          petName: p.pet?.name ?? "",
          description:
            (p.service
              ? `${p.service.emoji}${p.service.name}`
              : p.option
                ? `${p.option.product?.name ?? ""}> ${p.option.name}`
                : "서비스 미지정"),
          amount: i === 0 ? total : 0,
        }));

  const { error } = await admin.from("sales").insert({
    shop_id: reservation.shop_id,
    reservation_id: reservation.id,
    customer_id: reservation.customer_id,
    staff_id: saleDetail ? saleDetail.staffId : reservation.staff_id,
    sale_date: reservation.date,
    items,
    total_amount: total,
    cash_amount: payment.cash,
    card_amount: payment.card,
    transfer_amount: payment.transfer,
  });
  if (error) return { ok: false, error: "매출 등록에 실패했습니다." };
  return { ok: true };
}

/** 완료된 예약에 나중에 매출을 등록할 때 사용 */
export async function registerSaleForReservation(
  reservationId: string,
  payment: PaymentInput,
  saleDetail?: SaleDetailInput
): Promise<ActionResult> {
  const ctx = await requireShop();
  if (!ctx) return { ok: false, error: "로그인이 필요합니다." };

  // 내 매장 예약인지 확인
  const supabase = await createClient();
  const { data: reservation } = await supabase
    .from("reservations")
    .select("id")
    .eq("id", reservationId)
    .eq("shop_id", ctx.shop!.id)
    .single();
  if (!reservation) return { ok: false, error: "예약을 찾을 수 없습니다." };

  const result = await createSaleFromReservation(
    reservationId,
    payment,
    saleDetail
  );
  if (!result.ok) return result;

  revalidatePath("/reservations");
  revalidatePath("/sales");
  return { ok: true };
}

// ---------------- 예약 상세에서 메모만 바로 수정 ----------------

export type MemoTarget = "reservation" | "customer" | "pet";

/** 메모 칸만 바꾼다 (예약 내용·상태는 그대로, 알림톡 발송 없음) */
export async function updateMemo(
  target: MemoTarget,
  id: string,
  memo: string
): Promise<ActionResult> {
  const ctx = await requireShop();
  if (!ctx) return { ok: false, error: "로그인이 필요합니다." };

  const profile = ctx.profile!;
  const table = { reservation: "reservations", customer: "customers", pet: "pets" }[
    target
  ];
  if (!table) return { ok: false, error: "잘못된 요청입니다." };
  if (
    target === "reservation" &&
    !hasPermission(profile, "create") &&
    !hasPermission(profile, "update")
  ) {
    return { ok: false, error: "예약 메모를 수정할 권한이 없습니다." };
  }

  // 예약 행은 DB 정책상 "변경/취소" 권한만 수정할 수 있어, 등록 권한만 있는 직원도 메모를
  // 남길 수 있도록 위에서 권한을 확인한 뒤 자기 매장 예약의 메모만 관리자 키로 바꾼다.
  const db = target === "reservation" ? createAdminClient() : await createClient();
  const { data, error } = await db
    .from(table)
    .update({ memo: memo.trim() })
    .eq("id", id)
    .eq("shop_id", ctx.shop!.id)
    .select("id");
  if (error || data.length === 0) {
    return { ok: false, error: "메모 저장에 실패했습니다." };
  }

  revalidatePath("/reservations");
  if (target !== "reservation") revalidatePath("/customers");
  return { ok: true };
}

// ---------------- 날짜별 메모 ----------------

export async function saveDailyMemo(
  date: string,
  memo: string
): Promise<ActionResult> {
  const ctx = await requireShop();
  if (!ctx) return { ok: false, error: "로그인이 필요합니다." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("daily_memos")
    .upsert(
      { shop_id: ctx.shop!.id, date, memo },
      { onConflict: "shop_id,date" }
    );
  if (error) return { ok: false, error: "메모 저장에 실패했습니다." };

  revalidatePath("/reservations");
  return { ok: true };
}
