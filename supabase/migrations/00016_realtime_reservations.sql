-- 예약 화면 실시간 반영: 다른 기기에서 바꾼 내용을 바로 알 수 있게 변경 신호를 켠다.
-- 데이터는 바꾸지 않는다. 신호는 기존 조회 권한(RLS)을 그대로 따르므로 자기 매장 것만 받는다.
-- 여러 번 실행해도 안전하다.

do $$
declare
  t text;
begin
  foreach t in array array['reservations', 'sales', 'customers', 'pets', 'daily_memos'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
