/**
 * teepee 고객 검색 API(POST /api/v2/shop/{shopId}/customer/search) 응답을
 * DearPet의 customers/pets 스키마로 변환한다.
 *
 * 옮겨지지 않는 필드: teepee의 isNeutral(중성화 여부)은 DearPet의 pets.marking
 * (마킹여부, 완전히 다른 개념)과 매칭되지 않아 항상 null로 둔다.
 */

const breedKey = (name) => name.replace(/\(.*?\)/g, "").replace(/\s/g, "");

/**
 * teepee 품종 목록(GET /api/v1/shop/{shopId}/breeds) → Map(shopBreedSeq → 품종명).
 * 고객 검색 응답의 shopBreedName은 항상 null이고 번호(shopBreedSeq)만 오기 때문에 필요하다.
 * 띄어쓰기·괄호만 다른 품종은 DearPet 품종 목록(knownBreeds)의 표기로 통일한다.
 */
export function buildBreedMap(json, knownBreeds = []) {
  const known = new Map(knownBreeds.map((name) => [breedKey(name), name]));
  return new Map(
    Object.values(json?.data ?? {})
      .flat()
      .map((b) => [b.shopBreedSeq, known.get(breedKey(b.name)) ?? b.name.trim()])
  );
}

/** teepee 고객 1건 → { customer, pets } (state가 NORMAL이 아니면 null 반환) */
export function transformCustomer(raw, breedBySeq = new Map()) {
  if (raw.state !== "NORMAL") return null;

  const phones = [];
  if (raw.mobilePhone1?.displayNumber) phones.push(raw.mobilePhone1.displayNumber);
  for (const p of raw.additionalPhoneNumbers ?? []) {
    if (p?.displayNumber) phones.push(p.displayNumber);
  }

  const pets = (raw.pets ?? [])
    .filter((p) => p.state === "NORMAL")
    .map((p) => {
      const weight = parseFloat(p.petWeight);
      const age =
        typeof p.birthYear === "number" && p.birthYear > 1980 // 미입력은 0으로 온다
          ? new Date().getFullYear() - p.birthYear
          : null;
      return {
        name: (p.petName ?? "").trim(),
        species: p.petType === "CAT" ? "cat" : "dog",
        breed: p.shopBreedName || breedBySeq.get(p.shopBreedSeq) || "",
        weight_kg: Number.isFinite(weight) && weight > 0 ? weight : null,
        age_years: age,
        marking: null,
        memo: p.memo ?? "",
      };
    })
    .filter((p) => p.name);

  return {
    customer: {
      name: (raw.callName ?? raw.name ?? "").trim(),
      phones,
      memo: raw.memo ?? "",
      alimtalk_opt_in: raw.isReceiveAlimtalk ?? raw.receiveAlimtalk ?? true,
    },
    pets,
    sourceCustomerSeq: raw.customerSeq,
  };
}

/** 검색 API 응답 전체(JSON) → 변환된 레코드 배열 (탈퇴 고객은 건너뜀) */
export function transformSearchResponse(json, breedBySeq) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.map((row) => transformCustomer(row, breedBySeq)).filter(Boolean);
}

/**
 * teepee 예약 상태 → DearPet reservation_status.
 * CONFIRMED(예약중)/FINISHING(미용중) 등 진행 중 상태는 이관 대상이 아니라 매핑하지 않는다
 * (팀이 DearPet으로 넘어온 시점 이후 예약은 DearPet에서 새로 잡으므로).
 */
const TEEPEE_STATUS_MAP = {
  COMPLETED: "completed",
  CANCELLED: "canceled",
  NOSHOW: "no_show",
};

const LEADING_EMOJI_RE = /^[\p{Extended_Pictographic}️‍]+/u;

/** "🐶전체미용" → "전체미용" (서비스명 매칭용 이모지 제거) */
export function stripLeadingEmoji(label) {
  return (label ?? "").replace(LEADING_EMOJI_RE, "").trim();
}

/** "🐶전체미용" → "🐶" (새 서비스 생성 시 이모지 재사용) */
export function extractLeadingEmoji(label) {
  const m = (label ?? "").match(LEADING_EMOJI_RE);
  return m ? m[0] : "";
}

/**
 * teepee POST .../reservation/history 응답의 예약 1건(raw, `.current` 스냅샷 포함) →
 * DearPet reservations/reservation_pets 매핑용 중간 표현.
 * 완료/취소/노쇼가 아닌 예약(진행 중)은 null을 반환한다.
 */
export function transformReservationRecord(raw) {
  const cur = raw?.current;
  const status = cur && TEEPEE_STATUS_MAP[cur.status];
  if (!cur || !status || !cur.visitDateTime) return null;

  const date = cur.visitDateTime.slice(0, 10);
  const startTime = cur.visitDateTime.slice(11, 16);
  const endTime = cur.visitEndDateTime ? cur.visitEndDateTime.slice(11, 16) : startTime;
  const serviceItem = (cur.serviceItems ?? [])[0] ?? null;

  return {
    sourceReservationSeq: cur.reservationSeq,
    status,
    date,
    startTime,
    endTime,
    memo: cur.memo ?? "",
    employeeName: (cur.employees ?? [])[0]?.employeeName ?? null,
    serviceLabel: serviceItem ? stripLeadingEmoji(serviceItem.serviceItemName) : null,
    serviceEmoji: serviceItem ? extractLeadingEmoji(serviceItem.serviceItemName) : "",
    serviceDurationMin: serviceItem?.serviceTime ?? null,
    petNames: (cur.pets ?? []).map((p) => (p.petName ?? "").trim()).filter(Boolean),
  };
}

/** reservation/history 응답 전체(JSON) → 변환된 예약 레코드 배열 (진행 중 예약 제외) */
export function transformReservationHistory(json) {
  const rows = Array.isArray(json?.data?.reservations) ? json.data.reservations : [];
  return rows.map(transformReservationRecord).filter(Boolean);
}

/** 아직 진행 전인 teepee 예약(CONFIRMED) 1건 → 변환된 예약. 그 외 상태는 null */
export function transformUpcomingReservation(raw) {
  const cur = raw?.current;
  if (cur?.status !== "CONFIRMED") return null;
  const rec = transformReservationRecord({ current: { ...cur, status: "COMPLETED" } });
  return rec && { ...rec, status: "reserved", customer: cur.customer };
}

const PAY_COLUMN = { CASH: "cash_amount", CARD: "card_amount", BANK: "transfer_amount" };

/**
 * teepee POST .../sales/statistics 응답의 매출 1건 → DearPet sales 행의 중간 표현.
 * salesEntries[].price는 수량이 이미 곱해진 금액이다. 할인 등으로 항목 합과 총액이 다르면
 * 차액을 "할인" 항목으로 넣어 항목 합 = 총액을 유지한다.
 */
export function transformSale(raw) {
  const petNames = raw.pets.map((p) => p.petName.trim()).join(", ");
  const items = raw.salesEntries.map((e) => ({
    petName: petNames,
    description: e.count > 1 ? `${e.salesItemName} x${e.count}` : e.salesItemName,
    amount: e.price,
  }));
  const diff = raw.totalAmount - items.reduce((sum, i) => sum + i.amount, 0);
  if (diff !== 0) {
    items.push({ petName: "", description: diff < 0 ? "할인" : "기타", amount: diff });
  }
  const amounts = { cash_amount: 0, card_amount: 0, transfer_amount: 0 };
  for (const pay of raw.payMethods) {
    const column = PAY_COLUMN[pay.payType];
    if (!column) throw new Error(`알 수 없는 결제수단: ${pay.payType}`);
    amounts[column] += pay.payAmount;
  }
  return {
    customerSeq: raw.customerSeq,
    employeeName: raw.employees[0]?.employeeName ?? null,
    row: {
      sale_date: raw.salesDateTime.slice(0, 10),
      items,
      total_amount: raw.totalAmount,
      ...amounts,
      memo: raw.memo ?? "",
      created_at: raw.regDateTime,
    },
  };
}
