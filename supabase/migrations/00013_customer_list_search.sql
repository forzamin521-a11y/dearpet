-- 고객 목록: 검색(이름/반려동물명/휴대폰 뒷자리) + 필터(단골/미방문 개월수) +
-- 페이지네이션 + 방문 통계(완료/취소/노쇼/최근 방문일)를 단일 쿼리로 처리한다.
-- 기존에는 페이지 진입/검색마다 매장 전체 고객과 전체 예약을 읽어와 Node에서
-- 필터링했기 때문에 고객·예약이 늘어날수록 느려졌다 (teepee 이관 이후 고객
-- 1,700명대 / 예약 4,000건대).
create or replace function list_customers(
  p_shop_id uuid,
  p_search text default null,
  p_filter text default null, -- null/'all' | 'frequent' | 'inactive'
  p_inactive_months int default 3,
  p_limit int default 30,
  p_offset int default 0
)
returns table (
  id uuid,
  shop_id uuid,
  name text,
  phones text[],
  memo text,
  alimtalk_opt_in boolean,
  created_at timestamptz,
  pets jsonb,
  completed_count bigint,
  canceled_count bigint,
  no_show_count bigint,
  last_visit_date date,
  total_count bigint
)
language sql stable
as $$
  with stats as (
    select
      r.customer_id,
      count(*) filter (where r.status = 'completed') as completed_count,
      count(*) filter (where r.status = 'canceled') as canceled_count,
      count(*) filter (where r.status = 'no_show') as no_show_count,
      max(r.date) filter (where r.status = 'completed') as last_visit_date
    from reservations r
    where r.shop_id = p_shop_id
    group by r.customer_id
  ),
  filtered as (
    select
      c.*,
      coalesce(s.completed_count, 0) as completed_count,
      coalesce(s.canceled_count, 0) as canceled_count,
      coalesce(s.no_show_count, 0) as no_show_count,
      s.last_visit_date
    from customers c
    left join stats s on s.customer_id = c.id
    where c.shop_id = p_shop_id
      and (
        p_search is null or btrim(p_search) = '' or
        c.name ilike '%' || p_search || '%' or
        exists (
          select 1 from pets p
          where p.customer_id = c.id and p.name ilike '%' || p_search || '%'
        ) or
        (
          regexp_replace(p_search, '[^0-9]', '', 'g') <> '' and
          exists (
            select 1 from unnest(c.phones) as ph
            where regexp_replace(ph, '[^0-9]', '', 'g')
              like '%' || regexp_replace(p_search, '[^0-9]', '', 'g') || '%'
          )
        )
      )
      and (
        p_filter is null or p_filter = 'all' or
        (p_filter = 'frequent' and coalesce(s.completed_count, 0) >= 3) or
        (p_filter = 'inactive' and (
          s.last_visit_date is null
          or s.last_visit_date < (current_date - make_interval(months => p_inactive_months))
        ))
      )
  )
  select
    f.id, f.shop_id, f.name, f.phones, f.memo, f.alimtalk_opt_in, f.created_at,
    coalesce(
      (select jsonb_agg(to_jsonb(p) - 'shop_id' - 'customer_id' order by p.created_at)
       from pets p where p.customer_id = f.id),
      '[]'::jsonb
    ) as pets,
    f.completed_count, f.canceled_count, f.no_show_count, f.last_visit_date,
    count(*) over() as total_count
  from filtered f
  order by f.name nulls last, f.id
  limit p_limit offset p_offset;
$$;

grant execute on function list_customers(uuid, text, text, int, int, int) to authenticated;
