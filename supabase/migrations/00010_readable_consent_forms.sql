-- 동의서 가독성 개선:
-- 긴 문장을 항목별로 줄바꿈하고, 섹션을 최소한의 이모지+글머리표(•)로 구분한다.
-- 이미 매장이 직접 수정한 동의서는 건드리지 않기 위해, 기본 문구 그대로인 것만 갱신한다.

update consent_forms
set content = E'📋 예약 정보\n• 매장명 : {{shopName}}\n• 반려동물 : {{dispPet}}\n• 보호자 : {{dispCustomer}}\n• 이용일시 : {{visitDateTime}}\n\n⚠️ 미용 전 안내사항\n• 소홀함 없이 최대한 배려하여 미용해 드립니다.\n• 털 엉킴이 심하거나 공격성이 있는 반려동물은 추가금이 발생할 수 있습니다.\n• 짧은 기계 미용, 심한 엉킴 제거 후에는 피부 자극으로 긁거나 핥을 수 있습니다.\n• 반려견 피부는 사람보다 약해 긁거나 핥으면 상처·진물이 생길 수 있습니다.\n• 일시적인 미용 스트레스는 대부분 2~5일 내 사라집니다.\n\n✅ 위 내용을 숙지하였으며, 매장 이용에 동의합니다.'
where title = '미용 동의서'
  and content = E'매장명 : {{shopName}}\n반려동물 정보 : {{dispPet}}\n보호자 정보 : {{dispCustomer}}\n서비스 이용일 : {{visitDateTime}}\n\n본 매장은 애견미용을 의뢰하신 반려동물을 미용함에 있어 소홀함 없이 최대한 배려하여 미용할 것을 약속드립니다.\n털이 길거나 엉킴이 심한 경우, 겁이 많아서 공격성이 있거나, 사나운 반려동물들은 추가금이 있습니다.\n짧은 기계 미용과, 많은 털 엉킴이 있었을 경우 미용 후 자극이 와서 긁거나 핥을 수 있습니다.\n반려견의 피부는 사람에 비해 약하기 때문에, 미용 후 긁거나 핥으면 상처가 나거나 진물이 나는 경우가 있습니다.\n일시적으로 미용 스트레스가 올 수 있으나 대부분 2~5일 후 점차 사라지게 됩니다.\n\n위 내용을 숙지하고 매장 이용에 동의합니다.';

update consent_forms
set content = E'📋 예약 정보\n• 매장명 : {{shopName}}\n• 반려동물 : {{dispPet}}\n• 보호자 : {{dispCustomer}}\n• 이용일시 : {{visitDateTime}}\n\n⚠️ 노령견·기저질환 안내사항\n• 7세 이상이거나 질병·수술 이력이 있는 반려동물의 건강상태를 고려해 안내드립니다.\n• 미용 중 지병·노환으로 인한 돌발 상황이 발생해도 매장에 민형사상 책임을 묻지 않는 데 동의합니다.\n• 위 사항을 제외하고는 최선을 다해 미용 서비스를 제공할 것을 약속드립니다.\n\n✅ 위 내용을 숙지하였으며, 매장 이용에 동의합니다.'
where title = '노령견 미용 동의서'
  and content = E'매장명 : {{shopName}}\n반려동물 정보 : {{dispPet}}\n보호자 정보 : {{dispCustomer}}\n서비스 이용일 : {{visitDateTime}}\n\n본 매장은 미용 반려동물의 나이가 7세 이상이거나, 질병 또는 수술 경험이 있는 반려동물의 건강상태를 고려하여 안내사항을 말씀드리며, 이용 동의서를 받고자 합니다.\n보호자는 반려동물의 미용을 매장에 위탁함에 있어 이용 중 반려동물이 보유하고 있는 각종 질병이나 노환으로 인한 돌발사태가 발생할 경우 매장에 일체의 민형사상의 법적책임을 묻지 않을 것을 동의하고 동의서를 서명하여 제출합니다.\n단, 본 매장은 위 사항을 제외하고는 의뢰 받은 반려동물의 미용 행위를 수행함에 있어 최선을 다해 서비스를 제공할 것을 약속합니다.\n\n위 내용을 숙지하고 매장 이용에 동의합니다.';

-- 신규 매장 시드 함수에도 반영 (그 외 내용은 00007과 동일)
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

  insert into consent_forms (shop_id, title, content, sort_order) values
    (p_shop_id, '미용 동의서',
E'📋 예약 정보\n• 매장명 : {{shopName}}\n• 반려동물 : {{dispPet}}\n• 보호자 : {{dispCustomer}}\n• 이용일시 : {{visitDateTime}}\n\n⚠️ 미용 전 안내사항\n• 소홀함 없이 최대한 배려하여 미용해 드립니다.\n• 털 엉킴이 심하거나 공격성이 있는 반려동물은 추가금이 발생할 수 있습니다.\n• 짧은 기계 미용, 심한 엉킴 제거 후에는 피부 자극으로 긁거나 핥을 수 있습니다.\n• 반려견 피부는 사람보다 약해 긁거나 핥으면 상처·진물이 생길 수 있습니다.\n• 일시적인 미용 스트레스는 대부분 2~5일 내 사라집니다.\n\n✅ 위 내용을 숙지하였으며, 매장 이용에 동의합니다.', 0),
    (p_shop_id, '노령견 미용 동의서',
E'📋 예약 정보\n• 매장명 : {{shopName}}\n• 반려동물 : {{dispPet}}\n• 보호자 : {{dispCustomer}}\n• 이용일시 : {{visitDateTime}}\n\n⚠️ 노령견·기저질환 안내사항\n• 7세 이상이거나 질병·수술 이력이 있는 반려동물의 건강상태를 고려해 안내드립니다.\n• 미용 중 지병·노환으로 인한 돌발 상황이 발생해도 매장에 민형사상 책임을 묻지 않는 데 동의합니다.\n• 위 사항을 제외하고는 최선을 다해 미용 서비스를 제공할 것을 약속드립니다.\n\n✅ 위 내용을 숙지하였으며, 매장 이용에 동의합니다.', 1);
end $$;
