-- 고객 목록/예약 캘린더 조회 속도 개선.
-- 기존 정책은 is_shop_member(shop_id)를 "행마다" 실행해서, 고객·예약이 수천 건이면
-- 권한 확인만 수천 번 반복됐다. 판정 기준은 그대로 두고, (select ...)로 감싸
-- 쿼리당 한 번만 계산하도록 바꾼다. 쓰기(with check) 조건은 변경하지 않는다.

alter policy customers_all on customers
  using ((select is_super_admin()) or shop_id = (select current_shop_id()));

alter policy pets_all on pets
  using ((select is_super_admin()) or shop_id = (select current_shop_id()));

alter policy reservations_select on reservations
  using ((select is_super_admin()) or shop_id = (select current_shop_id()));

alter policy reservation_pets_all on reservation_pets
  using (exists (
    select 1 from reservations r
    where r.id = reservation_id
      and ((select is_super_admin()) or r.shop_id = (select current_shop_id()))
  ));

alter policy sales_select on sales
  using (
    ((select is_super_admin()) or shop_id = (select current_shop_id()))
    and (select has_permission('stats'))
  );

alter policy consent_submissions_all on consent_submissions
  using ((select is_super_admin()) or shop_id = (select current_shop_id()));

-- 예약에 딸린 데이터와 고객별 방문 기록을 찾을 때 쓰는 인덱스
create index if not exists idx_reservations_customer on reservations (customer_id);
create index if not exists idx_sales_reservation on sales (reservation_id);
create index if not exists idx_consent_submissions_reservation on consent_submissions (reservation_id);
