-- 신규 매장 온보딩 마법사:
-- 승인 후 매장관리자의 첫 로그인 시 설정 마법사를 띄우기 위한 플래그.
-- 이미 운영 중인 기존 매장은 마법사를 다시 보여줄 필요가 없으므로 전부 완료 처리한다.

alter table shops add column onboarded boolean not null default false;
update shops set onboarded = true;

-- seed_shop_defaults를 마법사에서 여러 번 호출해도(기본세팅 버튼 + 완료 시 재확인 등)
-- 안전하도록 동의서 삽입에도 멱등성 가드를 추가한다 (services/sale_products/알림톡은 이미 가드가 있음).
create or replace function seed_shop_defaults(p_shop_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into alimtalk_templates (shop_id, kind, enabled) values
    (p_shop_id, 'basic',     true),
    (p_shop_id, 'senior',    true),
    (p_shop_id, 'consent',   true),
    (p_shop_id, 'confirm',   true),
    (p_shop_id, 'deposit',   false),
    (p_shop_id, 'pre_visit', false),
    (p_shop_id, 'change',    false),
    (p_shop_id, 'cancel',    true),
    (p_shop_id, 'finishing', true),
    (p_shop_id, 'no_show',   false)
  on conflict (shop_id, kind) do nothing;

  insert into services (shop_id, name, emoji, duration_minutes, sort_order)
  select p_shop_id, v.name, v.emoji, v.dur, v.ord
  from (values
    ('목욕',            '🛁', 30,  0),
    ('목욕+얼컷',       '🫧', 60,  1),
    ('부분+목욕',       '🐾', 60,  2),
    ('부분+목욕+얼컷',  '😊', 60,  3),
    ('전체미용',        '🐶', 120, 4),
    ('스포팅',          '🐩', 180, 5),
    ('전체가위컷',      '✂️', 180, 6)
  ) as v(name, emoji, dur, ord)
  where not exists (select 1 from services e where e.shop_id = p_shop_id);

  perform seed_sale_products(p_shop_id);

  insert into consent_forms (shop_id, title, content, sort_order)
  select p_shop_id, v.title, v.content, v.ord
  from (values
    ('미용 동의서',
E'📋 예약 정보\n• 매장명 : {{shopName}}\n• 반려동물 : {{dispPet}}\n• 보호자 : {{dispCustomer}}\n• 이용일시 : {{visitDateTime}}\n\n⚠️ 미용 전 안내사항\n• 소홀함 없이 최대한 배려하여 미용해 드립니다.\n• 털 엉킴이 심하거나 공격성이 있는 반려동물은 추가금이 발생할 수 있습니다.\n• 짧은 기계 미용, 심한 엉킴 제거 후에는 피부 자극으로 긁거나 핥을 수 있습니다.\n• 반려견 피부는 사람보다 약해 긁거나 핥으면 상처·진물이 생길 수 있습니다.\n• 일시적인 미용 스트레스는 대부분 2~5일 내 사라집니다.\n\n✅ 위 내용을 숙지하였으며, 매장 이용에 동의합니다.',
      0),
    ('노령견 미용 동의서',
E'📋 예약 정보\n• 매장명 : {{shopName}}\n• 반려동물 : {{dispPet}}\n• 보호자 : {{dispCustomer}}\n• 이용일시 : {{visitDateTime}}\n\n⚠️ 노령견·기저질환 안내사항\n• 7세 이상이거나 질병·수술 이력이 있는 반려동물의 건강상태를 고려해 안내드립니다.\n• 미용 중 지병·노환으로 인한 돌발 상황이 발생해도 매장에 민형사상 책임을 묻지 않는 데 동의합니다.\n• 위 사항을 제외하고는 최선을 다해 미용 서비스를 제공할 것을 약속드립니다.\n\n✅ 위 내용을 숙지하였으며, 매장 이용에 동의합니다.',
      1)
  ) as v(title, content, ord)
  where not exists (
    select 1 from consent_forms e where e.shop_id = p_shop_id and e.title = v.title
  );
end $$;
