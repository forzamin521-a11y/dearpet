#!/usr/bin/env node
/**
 * 기존 고객 전화번호를 하이픈 포함 표준 형식으로 일괄 정리하는 내부 운영 스크립트.
 * (신규 저장분은 src/lib/actions/customers.ts, reservations.ts 가 자동으로 정리함.
 *  이 스크립트는 그 전에 이미 저장된 기존 고객들을 한 번 정리하기 위한 것.)
 *
 * 사용법:
 *   node scripts/normalize-phones/run.mjs --dry-run   # 몇 명이 바뀔지만 미리 확인
 *   node scripts/normalize-phones/run.mjs             # 실제 반영
 */
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const dryRun = process.argv.includes("--dry-run");

async function loadEnvLocal() {
  const path = new URL("../../.env.local", import.meta.url);
  const text = await readFile(path, "utf8");
  for (const line of text.split("\n")) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

/** src/lib/phone.ts 의 formatPhoneNumber 와 동일한 로직 (스크립트는 TS를 직접 import 할 수 없어 복제) */
function formatPhoneNumber(raw) {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw.trim();

  if (/^01[016789]/.test(digits)) {
    if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
    if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    return digits;
  }
  if (digits.startsWith("02")) {
    if (digits.length === 10) return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`;
    if (digits.length === 9) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
    return digits;
  }
  if (/^0\d{2}/.test(digits)) {
    if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
    if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    return digits;
  }
  if (digits.length === 8) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return digits;
}

async function main() {
  await loadEnvLocal();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 를 찾을 수 없습니다.");
    process.exit(1);
  }
  const supabase = createClient(supabaseUrl, serviceKey);

  // 전체 고객을 1000행 제한에 안 걸리게 페이지네이션으로 다 읽는다.
  let all = [];
  let from = 0;
  const PAGE = 1000;
  while (true) {
    const { data, error } = await supabase
      .from("customers")
      .select("id, phones")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("고객 조회 실패:", error.message);
      process.exit(1);
    }
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  console.log(`전체 고객 수: ${all.length}`);

  const toUpdate = [];
  for (const c of all) {
    const normalized = (c.phones ?? []).map((p) => formatPhoneNumber(p));
    const changed =
      normalized.length !== c.phones.length ||
      normalized.some((p, i) => p !== c.phones[i]);
    if (changed) toUpdate.push({ id: c.id, before: c.phones, after: normalized });
  }
  console.log(`형식을 바꿔야 하는 고객 수: ${toUpdate.length}`);

  if (dryRun) {
    console.log("\n--dry-run: DB에는 쓰지 않습니다. 샘플 5건:");
    console.log(JSON.stringify(toUpdate.slice(0, 5), null, 2));
    return;
  }

  let updated = 0;
  let failed = 0;
  const CONCURRENCY = 20;
  for (let i = 0; i < toUpdate.length; i += CONCURRENCY) {
    const chunk = toUpdate.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (c) => {
        const { error } = await supabase
          .from("customers")
          .update({ phones: c.after })
          .eq("id", c.id);
        if (error) {
          failed++;
          console.error(`\n업데이트 실패 (${c.id}):`, error.message);
        } else {
          updated++;
        }
      })
    );
    process.stdout.write(`\r진행: ${Math.min(i + CONCURRENCY, toUpdate.length)}/${toUpdate.length}`);
  }
  console.log("");
  console.log(`완료 — 업데이트 ${updated}건 · 실패 ${failed}건`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
