#!/usr/bin/env node
/**
 * teepee 고객 데이터를 DearPet(Supabase)으로 이관하는 내부 운영 스크립트.
 *
 * 앱(제품)에는 절대 포함하지 않는다 — teepee의 비공개 API를 사용하므로
 * 매장이 자기 데이터를 자기 계정으로 옮길 때, 개발자가 매장의 동의를 받고
 * 대신 1회성으로 실행하는 용도로만 쓴다.
 *
 * 사용법:
 *   node scripts/teepee-import/run.mjs --shop-id=<uuid> --file=<teepee search API 응답 JSON 경로> [--dry-run]
 *   node scripts/teepee-import/run.mjs --shop-id=<uuid> --email=<teepee 로그인 이메일> --password=<비번> [--dry-run] [--with-history]
 *     (email/password 대신 TEEPEE_EMAIL / TEEPEE_PASSWORD 환경변수도 가능)
 *
 * --file 모드: teepee 고객 탭에서 로그인한 뒤 브라우저 개발자도구 Network 탭에서
 *   POST /api/v2/shop/{shopId}/customer/search 응답 JSON을 저장해 그 경로를 넘긴다.
 * --email/--password 모드: Playwright로 실제 로그인 화면을 그대로 통과시켜(비번은
 *   teepee 자바스크립트가 자체 암호화하므로 우리가 흉내내지 않는다) 토큰을 받아
 *   같은 API를 직접 호출한다. 최초 1회 `npx playwright install chromium` 필요.
 * --with-history: 고객/반려동물 이관 후, 완료·취소·노쇼로 끝난 과거 예약도
 *   POST /api/v1/shop/{shopId}/reservation/history 로 함께 이관한다(진행 중 예약 제외).
 *   이관된 예약은 reservations.imported=true 로 저장되어 캘린더에는 노출되지 않고
 *   고객 이력/통계(완료·취소·노쇼 카운트)에만 반영된다. --email/--password 모드 전용
 *   (로그인 세션의 jwt가 있어야 고객별 이력 API를 호출할 수 있다).
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { transformSearchResponse, transformReservationHistory } from "./transform.mjs";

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
    return { jwt, teepeeShopId, searchJson: await res.json() };
  } finally {
    await browser.close();
  }
}

/** teepee 예약 이력(완료/취소/노쇼) 이관 — 로그인 모드(jwt/teepeeShopId)에서만 가능 */
async function importReservationHistory({
  supabase,
  shopId,
  jwt,
  teepeeShopId,
  teepeeCustomers,
}) {
  console.log("\n과거 예약 이력(완료/취소/노쇼) 이관을 시작합니다...");

  const [{ data: customers }, { data: pets }, { data: services }, { data: staff }] =
    await Promise.all([
      supabase.from("customers").select("id, phones").eq("shop_id", shopId),
      supabase.from("pets").select("id, customer_id, name").eq("shop_id", shopId),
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
  const staffIdByLabel = new Map(); // "이름+이모지"와 이름만, 둘 다 키로 등록
  for (const s of staff ?? []) {
    staffIdByLabel.set(`${s.name}${s.emoji}`, s.id);
    if (!staffIdByLabel.has(s.name)) staffIdByLabel.set(s.name, s.id);
  }

  const targets = [];
  for (const tc of teepeeCustomers) {
    const digits = (tc.mobilePhone1?.displayNumber ?? "").replace(/\D/g, "");
    const customerId = digits && customerIdByPhone.get(digits);
    if (customerId) targets.push({ customerSeq: tc.customerSeq, customerId });
  }
  console.log(`대상 고객: ${targets.length}명 (전화번호로 DearPet 고객과 매칭)`);

  // 재실행 시 중복 방지: 이미 이관된 예약의 (customer_id, date, start_time) 조합
  const { data: existingImported } = await supabase
    .from("reservations")
    .select("customer_id, date, start_time")
    .eq("shop_id", shopId)
    .eq("imported", true);
  const existingKeys = new Set(
    (existingImported ?? []).map((r) => `${r.customer_id}::${r.date}::${r.start_time}`)
  );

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
      if (existingKeys.has(key)) {
        reservationsSkipped++;
        continue;
      }
      existingKeys.add(key);

      const staffId = (rec.employeeName && staffIdByLabel.get(rec.employeeName)) ?? null;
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

  if (!shopId) {
    console.error("--shop-id=<대상 매장 uuid> 가 필요합니다.");
    process.exit(1);
  }

  let searchJson;
  let jwt;
  let teepeeShopId;
  if (filePath) {
    const raw = await readFile(filePath, "utf8");
    // Playwright MCP가 저장한 파일은 "### Result" 같은 마크다운 헤더로
    // JSON을 감싸는 경우가 있어, 첫 '{'~마지막 '}' 구간만 추출한다.
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    searchJson = JSON.parse(raw.slice(start, end + 1));
  } else if (email && password) {
    ({ jwt, teepeeShopId, searchJson } = await fetchViaLogin(email, password));
  } else {
    console.error(
      "--file=<경로> 또는 --email/--password(혹은 TEEPEE_EMAIL/TEEPEE_PASSWORD)가 필요합니다."
    );
    process.exit(1);
  }

  const records = transformSearchResponse(searchJson);
  const totalPets = records.reduce((sum, r) => sum + r.pets.length, 0);
  console.log(`teepee에서 확인된 매장 이용 고객: ${records.length}명 (탈퇴 고객 제외)`);
  console.log(`반려동물 합계: ${totalPets}마리`);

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

  if (dryRun) {
    console.log("\n--dry-run: DB에는 쓰지 않습니다. 샘플 2건:");
    console.log(JSON.stringify(records.slice(0, 2), null, 2));
    return;
  }

  if (withHistory && (!jwt || !teepeeShopId)) {
    console.error(
      "--with-history는 --email/--password(로그인) 모드에서만 사용할 수 있습니다. " +
        "(--file 모드는 예약 이력 API를 호출할 로그인 세션이 없습니다.)"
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

  const { data: existing, error: existingErr } = await supabase
    .from("customers")
    .select("phones")
    .eq("shop_id", shopId);
  if (existingErr) {
    console.error("기존 고객 조회 실패:", existingErr.message);
    process.exit(1);
  }
  const existingPhones = new Set(
    (existing ?? []).flatMap((c) => c.phones.map((p) => p.replace(/\D/g, "")))
  );
  const seenInBatch = new Set();

  let created = 0;
  let skipped = 0;
  let petCount = 0;
  let failed = 0;

  async function importOne(rec) {
    const digitPhones = rec.customer.phones.map((p) => p.replace(/\D/g, ""));
    const dupKey = digitPhones.find(Boolean) ?? `no-phone-${rec.sourceCustomerSeq}`;
    if (digitPhones.some((p) => p && existingPhones.has(p)) || seenInBatch.has(dupKey)) {
      skipped++;
      return;
    }
    seenInBatch.add(dupKey);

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
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
