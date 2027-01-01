-- 권한 상승 차단.
-- 기존 정책은 "본인 행인지"만 확인해서, 로그인한 사람이 API로 자기 role/shop_id/permissions를
-- 직접 바꾸거나 원장이 자기 매장 status를 approved로 바꿀 수 있었다.
-- 앱은 프로필 쓰기와 매장 승인을 모두 서버(서비스 키)에서 하므로 일반 계정의 쓰기 권한을 거둔다.

begin;

-- profiles: 일반 계정은 읽기만
revoke insert, update, delete on profiles from anon, authenticated;
drop policy if exists profiles_update_self on profiles;
drop policy if exists profiles_update_by_owner on profiles;
drop policy if exists profiles_delete_by_owner on profiles;

-- shops: 원장은 매장 정보 컬럼만 수정 (status, onboarded 등은 서버만)
revoke insert, update, delete on shops from anon, authenticated;
grant update (
  name, address, phone, business_hours, open_time, close_time,
  closed_days, intro, box_settings
) on shops to authenticated;

-- 기본값 설정 함수는 아무 매장 id나 받으므로 서버만 실행
revoke execute on function seed_shop_defaults(uuid) from public, anon, authenticated;
revoke execute on function seed_sale_products(uuid) from public, anon, authenticated;
grant execute on function seed_shop_defaults(uuid) to service_role;
grant execute on function seed_sale_products(uuid) to service_role;

commit;
