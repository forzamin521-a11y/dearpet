/**
 * teepee 고객 검색 API(POST /api/v2/shop/{shopId}/customer/search) 응답을
 * DearPet의 customers/pets 스키마로 변환한다.
 *
 * 옮겨지지 않는 필드: teepee의 isNeutral(중성화 여부)은 DearPet의 pets.marking
 * (마킹여부, 완전히 다른 개념)과 매칭되지 않아 항상 null로 둔다.
 */

/** teepee 고객 1건 → { customer, pets } (state가 NORMAL이 아니면 null 반환) */
export function transformCustomer(raw) {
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
        typeof p.birthYear === "number"
          ? new Date().getFullYear() - p.birthYear
          : null;
      return {
        name: (p.petName ?? "").trim(),
        species: p.petType === "CAT" ? "cat" : "dog",
        breed: p.shopBreedName ?? "",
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
export function transformSearchResponse(json) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.map(transformCustomer).filter(Boolean);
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
