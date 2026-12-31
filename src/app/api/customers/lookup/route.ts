import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { CustomerProfile } from "@/lib/types";

// Supabase가 한 번에 돌려주는 최대 행 수
const CHUNK = 1000;

/**
 * 빠른조회용 매장 전체 고객 목록. 브라우저가 미리 받아 두고 입력 즉시 기기 안에서 검색한다.
 * 로그인한 사용자의 RLS가 적용되는 클라이언트로 조회한다.
 */
export async function GET() {
  const { profile, shop } = await getAuthContext();
  if (!profile || !shop || shop.status !== "approved") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const fetchChunk = (index: number) =>
    supabase
      .from("customers")
      .select(
        "id, name, phones, memo, alimtalk_opt_in, pets(id, name, species, breed, weight_kg, age_years, marking, memo)",
        index === 0 ? { count: "exact" } : undefined
      )
      .eq("shop_id", shop.id)
      .order("id")
      .range(index * CHUNK, (index + 1) * CHUNK - 1);

  const first = await fetchChunk(0);
  const chunkCount = Math.ceil((first.count ?? 0) / CHUNK);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, chunkCount - 1) }, (_, i) =>
      fetchChunk(i + 1)
    )
  );
  const results = [first, ...rest];
  if (results.some((r) => r.error)) {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }

  return NextResponse.json(
    results.flatMap((r) => r.data ?? []) as CustomerProfile[],
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
