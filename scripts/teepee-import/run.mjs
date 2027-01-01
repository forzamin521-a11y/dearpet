#!/usr/bin/env node
/**
 * teepee 고객 데이터를 DearPet(Supabase)으로 이관하는 내부 운영 스크립트.
 *
 * 앱(제품)에는 절대 포함하지 않는다 — teepee의 비공개 API를 사용하므로
 * 매장이 자기 데이터를 자기 계정으로 옮길 때, 개발자가 매장의 동의를 받고
 * 대신 1회성으로 실행하는 용도로만 쓴다.
 *
 * 사용법:
 *   node scripts/teepee-import/run.mjs --shop-id=<uuid> --file=<teepee search API 응답 JSON 경로> --breeds-file=<breeds API 응답 JSON 경로> [--dry-run]
 *   node scripts/teepee-import/run.mjs --shop-id=<uuid> --email=<teepee 로그인 이메일> --password=<비번> [--dry-run] [--with-history]
 *     (email/password 대신 TEEPEE_EMAIL / TEEPEE_PASSWORD 환경변수도 가능)
 *
 * --file 모드: teepee 고객 탭에서 로그인한 뒤 브라우저 개발자도구 Network 탭에서
 *   POST /api/v2/shop/{shopId}/customer/search 응답 JSON을 저장해 그 경로를 넘긴다.
 * --email/--password 모드: Playwright로 실제 로그인 화면을 그대로 통과시켜(비번은
 *   teepee 자바스크립트가 자체 암호화하므로 우리가 흉내내지 않는다) 토큰을 받아
 *   같은 API를 직접 호출한다. 최초 1회 `npx playwright install chromium` 필요.
 * 이미 등록된 고객은 새로 만들지 않고, 품종이 비어 있는 반려동물의 품종만 채운다
 *   (매장이 직접 입력한 품종은 덮어쓰지 않는다). --dry-run은 DB와 비교한 결과만 출력한다.
 * --with-history: 고객/반려동물 이관 후, 완료·취소·노쇼로 끝난 과거 예약도
 *   POST /api/v1/shop/{shopId}/reservation/history 로 함께 이관한다(진행 중 예약 제외).
 *   이관된 예약은 reservations.imported=true 로 저장되어 캘린더에는 노출되지 않고
 *   고객 이력/통계(완료·취소·노쇼 카운트)에만 반영된다. --email/--password 모드 전용
 *   (로그인 세션의 jwt가 있어야 고객별 이력 API를 호출할 수 있다).
 * --with-sales: teepee 매출 전체를 이관한다. 재실행하면 이미 옮긴 매출은 건너뛴다.
 *   --sales-backup=<경로>를 주면 teepee 매출 원본도 파일로 남긴다.
 * --with-upcoming: 오늘 이후의 예정 예약을 이관한다. imported=true로 저장되어 캘린더에는
 *   보이지만 자동 사전 안내 알림톡(cron)은 나가지 않는다. 이 스크립트는 알림톡을 보내지 않는다.
 * (--with-* 옵션은 모두 --email/--password 모드 전용)
 */
import { readFile } from "node:fs/promises";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  buildBreedMap,
  transformReservationHistory,
  transformSale,
  transformSearchResponse,
  transformUpcomingReservation,
} from "./transform.mjs";

const args = process.argv.slice(2);
const getArg = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};
const hasFlag = (name) => args.includes(`--${name}`);

const TEEPEE_SEARCH_FILTER = {
  visitStartDate: null,
  visitEndDate: null,
  nonVisitStartDate: null,
  nonVisitEndDate: null,
  serviceTypes: [],
  customerRatings: [],
  noshowCount: 0,
  visitCount: 0,
  connectedGuardian: null,
  customerClassSeq: 0,
  voucherTemplateSeq: 0,
  remainDaysOfExpiresDate: -99,
  searchKeyword: "",
};

async function loadEnvLocal() {
  try {
    const path = fileURLToPath(new URL("../../.env.local", import.meta.url));
    const text = await readFile(path, "utf8");
    for (const line of text.split("\n")) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch {
    // .env.local 없으면 이미 설정된 실제 환경변수를 사용
  }
}

/** DearPet 품종 목록 (src/lib/breeds.ts — TS라 직접 import할 수 없어 문자열만 읽는다) */
async function loadKnownBreeds() {
  const path = fileURLToPath(new URL("../../src/lib/breeds.ts", import.meta.url));
  const text = await readFile(path, "utf8");
  return [...text.matchAll(/"([^"\n]*[가-힣][^"\n]*)"/g)].map((m) => m[1]);
}

/** Supabase는 한 번에 최대 1,000행만 돌려주므로 끝까지 나눠 읽는다. */
async function fetchAll(buildQuery) {
  const PAGE = 1000;
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await buildQuery()
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`DB 조회 실패: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

const digitsOf = (phone) => phone.replace(/\D/g, "");

/**
 * 이미 등록된 반려동물 중 품종이 빈 것을 전화번호 + 반려동물명으로 찾아 채울 목록을 만든다.
 * 같은 번호·이름에 품종이 둘 이상이면 어느 쪽인지 알 수 없으므로 건너뛴다.
 */
function planBreedFills(records, existingCustomers) {
  const breedsByPet = new Map();
  for (const rec of records) {
    for (const phone of rec.customer.phones.map(digitsOf).filter(Boolean)) {
      for (const pet of rec.pets) {
        if (!pet.breed) continue;
        const key = `${phone}::${pet.name}`;
        if (!breedsByPet.has(key)) breedsByPet.set(key, new Set());
        breedsByPet.get(key).add(pet.breed);
      }
    }
  }
  const fills = [];
  let ambiguous = 0;
  let unmatched = 0;
  for (const customer of existingCustomers) {
    for (const pet of customer.pets) {
      if (pet.breed.trim()) continue;
      const found = new Set(
        customer.phones.flatMap((p) => [
          ...(breedsByPet.get(`${digitsOf(p)}::${pet.name.trim()}`) ?? []),
        ])
      );
      if (found.size === 1) fills.push({ id: pet.id, breed: [...found][0] });
      else if (found.size > 1) ambiguous++;
      else unmatched++;
    }
  }
  return { fills, ambiguous, unmatched };
}

/** Playwright로 teepee에 로그인해 고객 검색 API 응답 + 이후 API 호출용 jwt/shopId를 받아온다. */
async function fetchViaLogin(email, password) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto("https://app.teepee.kr/");
    await page.getByRole("textbox", { name: "Email Address" }).fill(email);
    await page.getByRole("textbox", { name: "Password" }).fill(password);
    const [loginRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/login") && r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Login" }).click(),
    ]);
    const loginJson = await loginRes.json();
    if (loginJson.resultCode !== "SUCCESS") {
      throw new Error(`teepee 로그인 실패: ${loginJson.rawMessage || loginJson.resultCode}`);
    }
    const jwt = loginJson.data?.jwt;
    const teepeeShopId = loginJson.data?.user?.managingShopIds?.[0];
    if (!jwt || !teepeeShopId) throw new Error("로그인 응답에 jwt/shopId가 없습니다.");

    const res = await fetch(
      `https://api.teepee.kr/api/v2/shop/${teepeeShopId}/customer/search`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: jwt },
        body: JSON.stringify(TEEPEE_SEARCH_FILTER),
      }
    );
    if (!res.ok) throw new Error(`teepee 고객 조회 실패: HTTP ${res.status}`);
    const breedsRes = await fetch(
      `https://api.teepee.kr/api/v1/shop/${teepeeShopId}/breeds`,
      { headers: { Authorization: jwt } }
    );
    if (!breedsRes.ok) {
      throw new Error(`teepee 품종 목록 조회 실패: HTTP ${breedsRes.status}`);
    }
    return {
      jwt,
      teepeeShopId,
      searchJson: await res.json(),
      breedsJson: await breedsRes.json(),
    };
  } finally {
    await browser.close();
  }
}

async function teepeeApi({ jwt, teepeeShopId }, path, body) {
  const res = await fetch(`https://api.teepee.kr/api/v1/shop/${teepeeShopId}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: jwt },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok || json.resultCode !== "SUCCESS") {
    throw new Error(`teepee ${path} 조회 실패: HTTP ${res.status} ${json.resultCode}`);
  }
  return json.data;
}

/** 표시 이모지는 매장이 바꿀 수 있으므로 담당자는 글자만으로 맞춘다 ("원장님💜" → "원장님") */
const staffKey = (label) => (label ?? "").replace(/[^\p{L}\p{N}]/gu, "");
const buildStaffMap = (staff) =>
  new Map((staff ?? []).map((s) => [staffKey(s.name), s.id]));

/** teepee 고객 → DearPet 고객 찾기. 같은 번호를 여럿이 쓰면 호칭까지 맞는 고객만 고른다. */
async function loadMatchers(supabase, shopId, teepeeCustomers) {
  const [customers, { data: staff, error }] = await Promise.all([
    fetchAll(() =>
      supabase.from("customers").select("id, name, phones, pets(id, name)").eq("shop_id", shopId)
    ),
    supabase.from("profiles").select("id, name, emoji").eq("shop_id", shopId),
  ]);
  if (error) throw new Error(`직원 조회 실패: ${error.message}`);
  const byPhone = new Map();
  for (const c of customers) {
    for (const phone of new Set(c.phones.map(digitsOf).filter(Boolean))) {
      if (!byPhone.has(phone)) byPhone.set(phone, []);
      byPhone.get(phone).push(c);
    }
  }
  const findCustomer = (tc) => {
    const found = byPhone.get(digitsOf(tc?.mobilePhone1?.displayNumber ?? "")) ?? [];
    if (found.length <= 1) return found[0] ?? null;
    const sameName = found.filter(
      (c) => c.name === (tc.callName ?? tc.name ?? "").trim()
    );
    return sameName.length === 1 ? sameName[0] : null;
  };
  const customerBySeq = new Map(
    teepeeCustomers.map((tc) => [tc.customerSeq, findCustomer(tc)])
  );
  const staffIdByLabel = buildStaffMap(staff);
  return { findCustomer, customerBySeq, staffIdByLabel };
}

/** 매출 전체 이관 */
async function importSales({ supabase, shopId, session, teepeeCustomers, dryRun, backupPath }) {
  const { data: employees } = await fetch(
    `https://api.teepee.kr/api/v1/shop/${session.teepeeShopId}`,
    { headers: { Authorization: session.jwt } }
  ).then((r) => r.json());
  const employeeSeqs = [
    ...new Set(
      [...JSON.stringify(employees).matchAll(/"employeeSeq":(\d+)/g)].map((m) => Number(m[1]))
    ),
  ];
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - 2015 + 1 }, (_, i) => 2015 + i);
  const raws = [];
  let expected = 0;
  for (let i = 0; i < years.length; i += 4) {
    const parts = await Promise.all(
      years.slice(i, i + 4).map((year) =>
        teepeeApi(session, "/sales/statistics", {
          fromDate: `${year}-01-01`,
          toDate: `${year}-12-31`,
          employeeSelectKind: "ALL",
          employeeSeqs,
        })
      )
    );
    for (const part of parts) {
      raws.push(...part.sales);
      expected += part.totalAmount;
    }
  }
  if (backupPath) await writeFile(backupPath, JSON.stringify(raws));

  const { customerBySeq, staffIdByLabel } = await loadMatchers(
    supabase,
    shopId,
    teepeeCustomers
  );
  // 재실행 중복 방지: 등록 시각 + 총액이 같은 매출의 개수를 센다
  const keyOf = (r) => `${new Date(r.created_at).getTime()}::${r.total_amount}`;
  const existing = new Map();
  for (const r of await fetchAll(() =>
    supabase.from("sales").select("id, created_at, total_amount").eq("shop_id", shopId)
  )) {
    existing.set(keyOf(r), (existing.get(keyOf(r)) ?? 0) + 1);
  }

  const rows = [];
  let skipped = 0;
  let noCustomer = 0;
  const noStaff = new Map();
  for (const sale of raws.map(transformSale)) {
    const left = existing.get(keyOf(sale.row)) ?? 0;
    if (left > 0) {
      existing.set(keyOf(sale.row), left - 1);
      skipped++;
      continue;
    }
    const customer = customerBySeq.get(sale.customerSeq) ?? null;
    const staffId = staffIdByLabel.get(staffKey(sale.employeeName)) ?? null;
    if (!customer) noCustomer++;
    if (!staffId) {
      const label = sale.employeeName ?? "(없음)";
      noStaff.set(label, (noStaff.get(label) ?? 0) + 1);
    }
    rows.push({
      shop_id: shopId,
      customer_id: customer?.id ?? null,
      staff_id: staffId,
      ...sale.row,
    });
  }
  const sum = (list, f) => list.reduce((acc, x) => acc + f(x), 0);
  console.log(
    `\n매출: teepee ${raws.length}건 ${sum(raws, (r) => r.totalAmount).toLocaleString()}원 ` +
      `(teepee 집계 ${expected.toLocaleString()}원) · 이관 대상 ${rows.length}건 ` +
      `${sum(rows, (r) => r.total_amount).toLocaleString()}원 · 이미 있음 ${skipped}건`
  );
  console.log(
    `  고객 연결 안 됨 ${noCustomer}건 · 담당자 계정 없음 ${JSON.stringify(Object.fromEntries(noStaff))}`
  );
  const badPay = rows.filter(
    (r) => r.cash_amount + r.card_amount + r.transfer_amount !== r.total_amount
  ).length;
  const adjusted = rows.filter((r) => ["할인", "기타"].includes(r.items.at(-1)?.description));
  console.log(
    `  결제 합 불일치 ${badPay}건 · 할인 항목 추가 ${adjusted.length}건 ` +
      `(기타 ${adjusted.filter((r) => r.items.at(-1).description === "기타").length}건)`
  );
  if (dryRun) return;
  let created = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await supabase.from("sales").insert(chunk);
    if (error) throw new Error(`매출 저장 실패 (${created}건 저장 후): ${error.message}`);
    created += chunk.length;
  }
  console.log(`  매출 ${created}건 저장 완료`);
}

/** 오늘(KST) 이후 예정 예약 이관 */
async function importUpcoming({ supabase, shopId, session, teepeeCustomers, dryRun }) {
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const until = `${Number(today.slice(0, 4)) + 2}-12-31`;
  const raws = await teepeeApi(session, "/reservation", {
    fromDateTime: `${today}T00:00:00.000+09:00`,
    toDateTime: `${until}T23:59:59.999+09:00`,
  });
  const records = raws.map(transformUpcomingReservation).filter(Boolean);
  const { findCustomer, staffIdByLabel } = await loadMatchers(
    supabase,
    shopId,
    teepeeCustomers
  );
  const { data: services } = await supabase
    .from("services")
    .select("id, name")
    .eq("shop_id", shopId);
  const serviceIdByName = new Map((services ?? []).map((s) => [s.name.trim(), s.id]));
  const existing = await fetchAll(() =>
    supabase
      .from("reservations")
      .select("id, customer_id, date, start_time")
      .eq("shop_id", shopId)
      .gte("date", today)
  );
  const keys = new Set(
    existing.map((r) => `${r.customer_id}::${r.date}::${r.start_time.slice(0, 5)}`)
  );
  console.log(`\n예정 예약: teepee ${raws.length}건 중 예약 상태 ${records.length}건`);
  let created = 0;
  for (const rec of records) {
    const customer = findCustomer(rec.customer);
    const label = `${rec.date} ${rec.startTime}~${rec.endTime} ${rec.customer.callName}`;
    if (!customer) {
      console.error(`  고객을 찾지 못해 건너뜀: ${label}`);
      continue;
    }
    if (keys.has(`${customer.id}::${rec.date}::${rec.startTime}`)) {
      console.log(`  이미 있음: ${label}`);
      continue;
    }
    const petIds = rec.petNames
      .map((name) => customer.pets.find((p) => p.name === name)?.id)
      .filter(Boolean);
    const serviceId = serviceIdByName.get(rec.serviceLabel) ?? null;
    const staffId = staffIdByLabel.get(staffKey(rec.employeeName)) ?? null;
    console.log(
      `  ${label} · 반려동물 ${petIds.length}/${rec.petNames.length} · ` +
        `${rec.serviceLabel ?? "서비스 없음"}${rec.serviceLabel && !serviceId ? "(없는 서비스)" : ""} · ` +
        `${rec.employeeName}${staffId ? "" : "(계정 없음 → 미지정)"}`
    );
    if (dryRun) continue;
    const { data, error } = await supabase
      .from("reservations")
      .insert({
        shop_id: shopId,
        customer_id: customer.id,
        staff_id: staffId,
        date: rec.date,
        start_time: rec.startTime,
        end_time: rec.endTime,
        status: "reserved",
        memo: rec.memo,
        imported: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(`예정 예약 저장 실패 (${label}): ${error.message}`);
    if (petIds.length > 0) {
      const { error: petError } = await supabase.from("reservation_pets").insert(
        petIds.map((petId) => ({
          reservation_id: data.id,
          pet_id: petId,
          service_id: serviceId,
          addons: [],
        }))
      );
      if (petError) throw new Error(`예약 반려동물 저장 실패 (${label}): ${petError.message}`);
    }
    created++;
  }
  if (!dryRun) console.log(`  예정 예약 ${created}건 저장 완료`);
}

/** teepee 예약 이력(완료/취소/노쇼) 이관 — 로그인 모드(jwt/teepeeShopId)에서만 가능 */
async function importReservationHistory({
  supabase,
  shopId,
  jwt,
  teepeeShopId,
  teepeeCustomers,
  customerIdBySeq,
}) {
  console.log("\n과거 예약 이력(완료/취소/노쇼) 이관을 시작합니다...");

  const [customers, pets, { data: services }, { data: staff }] =
    await Promise.all([
      fetchAll(() =>
        supabase.from("customers").select("id, phones").eq("shop_id", shopId)
      ),
      fetchAll(() =>
        supabase.from("pets").select("id, customer_id, name").eq("shop_id", shopId)
      ),
      supabase.from("services").select("id, name").eq("shop_id", shopId),
      supabase.from("profiles").select("id, name, emoji").eq("shop_id", shopId),
    ]);

  const customerIdByPhone = new Map();
  for (const c of customers ?? []) {
    for (const p of c.phones) {
      const digits = p.replace(/\D/g, "");
      if (digits) customerIdByPhone.set(digits, c.id);
    }
  }
  const petIdByCustomerAndName = new Map();
  for (const p of pets ?? []) {
    petIdByCustomerAndName.set(`${p.customer_id}::${p.name}`, p.id);
  }
  const serviceIdByName = new Map();
  for (const s of services ?? []) serviceIdByName.set(s.name.trim(), s.id);
  const staffIdByLabel = buildStaffMap(staff);

  const targets = [];
  for (const tc of teepeeCustomers) {
    const digits = (tc.mobilePhone1?.displayNumber ?? "").replace(/\D/g, "");
    // 이번에 등록한 고객은 teepee 번호로 정확히 연결하고, 기존 고객만 전화번호로 찾는다
    const customerId =
      customerIdBySeq.get(tc.customerSeq) ?? (digits && customerIdByPhone.get(digits));
    if (customerId) targets.push({ customerSeq: tc.customerSeq, customerId });
  }
  console.log(`대상 고객: ${targets.length}명`);

  // 재실행 시 중복 방지: 이미 이관된 예약의 (customer_id, date, start_time) 조합
  const existingImported = await fetchAll(() =>
    supabase
      .from("reservations")
      .select("id, customer_id, date, start_time")
      .eq("shop_id", shopId)
      .eq("imported", true)
  );
  // DB의 start_time은 "HH:MM:SS", teepee 변환 결과는 "HH:MM"이라 앞 5자리로 맞춘다
  const existingKeys = new Set(
    existingImported.map(
      (r) => `${r.customer_id}::${r.date}::${String(r.start_time).slice(0, 5)}`
    )
  );

  const seenReservationSeqs = new Set();

  let reservationsCreated = 0;
  let reservationsSkipped = 0;
  let petsLinked = 0;
  let petsUnmatched = 0;
  let servicesCreated = 0;
  let failed = 0;

  async function ensureServiceId(rec) {
    if (!rec.serviceLabel) return null;
    const cached = serviceIdByName.get(rec.serviceLabel);
    if (cached) return cached;
    const { data, error } = await supabase
      .from("services")
      .insert({
        shop_id: shopId,
        name: rec.serviceLabel,
        emoji: rec.serviceEmoji || "✂️",
        duration_minutes: rec.serviceDurationMin || 60,
      })
      .select("id")
      .single();
    if (error || !data) {
      console.error(`\n서비스 생성 실패 (${rec.serviceLabel}):`, error?.message);
      return null;
    }
    serviceIdByName.set(rec.serviceLabel, data.id);
    servicesCreated++;
    return data.id;
  }

  async function importOneCustomerHistory({ customerSeq, customerId }) {
    const res = await fetch(
      `https://api.teepee.kr/api/v1/shop/${teepeeShopId}/reservation/history`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: jwt },
        body: JSON.stringify({
          customerSeq,
          shopId: teepeeShopId,
          searchType: "BY_CUSTOMER_SEQ",
        }),
      }
    );
    if (!res.ok) {
      failed++;
      return;
    }
    const records = transformReservationHistory(await res.json());

    for (const rec of records) {
      const key = `${customerId}::${rec.date}::${rec.startTime}`;
      // 같은 시각에 예약이 여러 건(반려동물별)일 수 있어, 이번 실행 안의 중복은 예약 번호로 가린다
      if (existingKeys.has(key) || seenReservationSeqs.has(rec.sourceReservationSeq)) {
        reservationsSkipped++;
        continue;
      }
      seenReservationSeqs.add(rec.sourceReservationSeq);

      const staffId = staffIdByLabel.get(staffKey(rec.employeeName)) ?? null;
      const serviceId = await ensureServiceId(rec);

      const { data: reservation, error: rErr } = await supabase
        .from("reservations")
        .insert({
          shop_id: shopId,
          customer_id: customerId,
          staff_id: staffId,
          date: rec.date,
          start_time: rec.startTime,
          end_time: rec.endTime,
          status: rec.status,
          memo: rec.memo,
          imported: true,
        })
        .select("id")
        .single();
      if (rErr || !reservation) {
        failed++;
        console.error(`\n예약 이관 실패 (${rec.date} ${rec.startTime}):`, rErr?.message);
        continue;
      }
      reservationsCreated++;

      const petRows = rec.petNames
        .map((name) => petIdByCustomerAndName.get(`${customerId}::${name}`))
        .filter(Boolean)
        .map((petId) => ({
          reservation_id: reservation.id,
          pet_id: petId,
          service_id: serviceId,
          addons: [],
        }));
      petsUnmatched += rec.petNames.length - petRows.length;
      if (petRows.length > 0) {
        const { error: rpErr } = await supabase.from("reservation_pets").insert(petRows);
        if (!rpErr) petsLinked += petRows.length;
      }
    }
  }

  const HISTORY_CONCURRENCY = 15;
  for (let i = 0; i < targets.length; i += HISTORY_CONCURRENCY) {
    const chunk = targets.slice(i, i + HISTORY_CONCURRENCY);
    await Promise.all(chunk.map(importOneCustomerHistory));
    process.stdout.write(
      `\r예약 이력 진행: ${Math.min(i + HISTORY_CONCURRENCY, targets.length)}/${targets.length}명`
    );
  }
  console.log("");
  console.log(
    `예약 이력 이관 완료 — 예약 ${reservationsCreated}건 생성 ` +
      `(반려동물 연결 ${petsLinked}건, 매칭 실패 ${petsUnmatched}건) · ` +
      `중복 건너뜀 ${reservationsSkipped}건 · 신규 서비스 ${servicesCreated}개 · 실패 ${failed}건`
  );
}

async function main() {
  const shopId = getArg("shop-id") ?? process.env.TARGET_SHOP_ID;
  const filePath = getArg("file");
  const email = getArg("email") ?? process.env.TEEPEE_EMAIL;
  const password = getArg("password") ?? process.env.TEEPEE_PASSWORD;
  const dryRun = hasFlag("dry-run");
  const withHistory = hasFlag("with-history");
  const withSales = hasFlag("with-sales");
  const withUpcoming = hasFlag("with-upcoming");

  if (!shopId) {
    console.error("--shop-id=<대상 매장 uuid> 가 필요합니다.");
    process.exit(1);
  }

  let searchJson;
  let breedsJson;
  let jwt;
  let teepeeShopId;
  if (filePath) {
    const raw = await readFile(filePath, "utf8");
    // Playwright MCP가 저장한 파일은 "### Result" 같은 마크다운 헤더로
    // JSON을 감싸는 경우가 있어, 첫 '{'~마지막 '}' 구간만 추출한다.
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    searchJson = JSON.parse(raw.slice(start, end + 1));
    const breedsPath = getArg("breeds-file");
    if (!breedsPath) {
      console.error("--file 모드에는 품종 목록 --breeds-file=<경로> 도 필요합니다.");
      process.exit(1);
    }
    breedsJson = JSON.parse(await readFile(breedsPath, "utf8"));
  } else if (email && password) {
    ({ jwt, teepeeShopId, searchJson, breedsJson } = await fetchViaLogin(email, password));
  } else {
    console.error(
      "--file=<경로> 또는 --email/--password(혹은 TEEPEE_EMAIL/TEEPEE_PASSWORD)가 필요합니다."
    );
    process.exit(1);
  }

  const breedBySeq = buildBreedMap(breedsJson, await loadKnownBreeds());
  const records = transformSearchResponse(searchJson, breedBySeq);
  const totalPets = records.reduce((sum, r) => sum + r.pets.length, 0);
  console.log(`teepee에서 확인된 매장 이용 고객: ${records.length}명 (탈퇴 고객 제외)`);
  const noBreed = records.flatMap((r) => r.pets).filter((p) => !p.breed).length;
  console.log(`반려동물 합계: ${totalPets}마리 (teepee에도 품종이 없는 ${noBreed}마리 포함)`);

  if (withHistory) {
    const teepeeCustomersAll = (searchJson.data ?? []).filter((r) => r.state === "NORMAL");
    const totals = teepeeCustomersAll.reduce(
      (acc, c) => {
        acc.completed += c.doneCount ?? 0;
        acc.canceled += c.cancelCount ?? 0;
        acc.noShow += c.noshowCount ?? 0;
        return acc;
      },
      { completed: 0, canceled: 0, noShow: 0 }
    );
    console.log(
      `과거 예약 이력 예상: 완료 ${totals.completed}건 · 취소 ${totals.canceled}건 · ` +
        `노쇼 ${totals.noShow}건 (전화번호 매칭에 실패하는 고객은 실제 이관 시 제외됩니다)`
    );
  }

  if ((withHistory || withSales || withUpcoming) && (!jwt || !teepeeShopId)) {
    console.error(
      "--with-history/--with-sales/--with-upcoming은 --email/--password(로그인) 모드에서만 사용할 수 있습니다. " +
        "(--file 모드는 해당 API를 호출할 로그인 세션이 없습니다.)"
    );
    process.exit(1);
  }

  await loadEnvLocal();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 를 찾을 수 없습니다.");
    process.exit(1);
  }
  const supabase = createClient(supabaseUrl, serviceKey);

  const existing = await fetchAll(() =>
    supabase
      .from("customers")
      .select("id, phones, pets(id, name, breed)")
      .eq("shop_id", shopId)
  );
  const existingPhones = new Set(
    existing.flatMap((c) => c.phones.map(digitsOf)).filter(Boolean)
  );

  const { fills, ambiguous, unmatched } = planBreedFills(records, existing);
  console.log(
    `품종 채우기 대상: ${fills.length}마리 (품종이 둘 이상이라 제외 ${ambiguous}마리 · ` +
      `teepee에서 못 찾음 ${unmatched}마리)`
  );

  const importExtras = async () => {
    const options = {
      supabase,
      shopId,
      session: { jwt, teepeeShopId },
      teepeeCustomers: (searchJson.data ?? []).filter((r) => r.state === "NORMAL"),
      dryRun,
    };
    if (withSales) {
      await importSales({ ...options, backupPath: getArg("sales-backup") });
    }
    if (withUpcoming) await importUpcoming(options);
  };

  if (dryRun) {
    const isNew = (r) =>
      !r.customer.phones.some((p) => existingPhones.has(digitsOf(p)));
    const fresh = records.filter(isNew);
    console.log(
      `신규 등록 대상: 고객 ${fresh.length}명 · 반려동물 ` +
        `${fresh.reduce((sum, r) => sum + r.pets.length, 0)}마리`
    );
    await importExtras();
    console.log("\n--dry-run: DB에는 쓰지 않습니다.");
    return;
  }

  // 같은 품종끼리 묶어서 갱신. breed가 비어 있을 때만 바꿔 매장이 입력한 값을 지킨다.
  const idsByBreed = new Map();
  for (const { id, breed } of fills) {
    if (!idsByBreed.has(breed)) idsByBreed.set(breed, []);
    idsByBreed.get(breed).push(id);
  }
  let filled = 0;
  for (const [breed, ids] of idsByBreed) {
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase
        .from("pets")
        .update({ breed })
        .eq("shop_id", shopId)
        .eq("breed", "")
        .in("id", ids.slice(i, i + 100))
        .select("id");
      if (error) console.error(`품종 갱신 실패 (${breed}):`, error.message);
      else filled += data.length;
    }
  }
  console.log(`품종 채움: ${filled}/${fills.length}마리`);

  const customerIdBySeq = new Map();

  let created = 0;
  let skipped = 0;
  let petCount = 0;
  let failed = 0;

  async function importOne(rec) {
    // 실행 전에 이미 있던 고객만 건너뛴다. teepee에서 가족 등이 같은 번호를 쓰는
    // 별도 고객이면 둘 다 등록한다.
    if (rec.customer.phones.some((p) => existingPhones.has(digitsOf(p)))) {
      skipped++;
      return;
    }

    const { data: customer, error: cErr } = await supabase
      .from("customers")
      .insert({ shop_id: shopId, ...rec.customer })
      .select("id")
      .single();
    if (cErr || !customer) {
      failed++;
      console.error(`\n고객 등록 실패 (${rec.customer.name}):`, cErr?.message);
      return;
    }

    customerIdBySeq.set(rec.sourceCustomerSeq, customer.id);

    if (rec.pets.length > 0) {
      const { error: pErr } = await supabase.from("pets").insert(
        rec.pets.map((p) => ({ shop_id: shopId, customer_id: customer.id, ...p }))
      );
      if (pErr) {
        console.error(`\n반려동물 등록 실패 (${rec.customer.name}):`, pErr.message);
      } else {
        petCount += rec.pets.length;
      }
    }
    created++;
  }

  const CONCURRENCY = 20;
  for (let i = 0; i < records.length; i += CONCURRENCY) {
    const chunk = records.slice(i, i + CONCURRENCY);
    await Promise.all(chunk.map(importOne));
    process.stdout.write(
      `\r진행: ${Math.min(i + CONCURRENCY, records.length)}/${records.length}`
    );
  }
  console.log("");
  console.log(
    `완료 — 신규 등록 ${created}명 (반려동물 ${petCount}마리) · 중복 건너뜀 ${skipped}명 · 실패 ${failed}건`
  );

  if (withHistory) {
    const teepeeCustomers = (searchJson.data ?? []).filter((r) => r.state === "NORMAL");
    await importReservationHistory({
      supabase,
      shopId,
      jwt,
      teepeeShopId,
      teepeeCustomers,
      customerIdBySeq,
    });
  }

  await importExtras();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
