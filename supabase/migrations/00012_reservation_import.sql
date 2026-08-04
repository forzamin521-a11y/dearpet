-- teepee 등 외부 시스템에서 이관한 과거 예약 표시 플래그.
-- 고객 상세 이력 / 완료·취소·노쇼 통계에는 포함되지만, 예약 캘린더에는 노출하지 않는다.
alter table reservations add column imported boolean not null default false;
