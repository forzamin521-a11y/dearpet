"use client";

import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { SLOT_MINUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  formatKoreanTime,
  kstDateString,
  minutesToTime,
  timeToMinutes,
  weekDays,
} from "@/lib/time";
import type { ReservationFull } from "@/lib/data/reservations";
import type { BoxSettings, Profile } from "@/lib/types";
import { PX_PER_MIN, ReservationBox } from "./day-grid";

// Date.getDay() 순서 (일=0 ~ 토=6)
const DAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];
/** 요일당 담당자 1열 너비 — 일간뷰처럼 옆으로 스크롤해서 여러 날을 이어 보게 고정폭으로 둔다 */
const COLUMN_WIDTH = 144;
/** 왼쪽 고정 시간축 너비(w-14, 56px) — 스크롤 위치 계산에 필요 */
const AXIS_WIDTH = 56;
/** 이만큼 옆으로 움직여야 드래그로 본다 — 그보다 작으면 평소처럼 클릭 */
const DRAG_THRESHOLD = 5;

/** PC에서 마우스로 누른 채 옆으로 끌면 가로로 스크롤한다 (터치는 브라우저 기본 스크롤을 쓴다) */
function useDragScroll(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { x: number; scrollLeft: number } | null = null;
    let dragging = false;
    let clickTimer: ReturnType<typeof setTimeout> | undefined;

    // 끌고 나서 손을 뗄 때 예약 등록/상세 창이 열리지 않게 그 클릭 한 번만 막는다
    const blockClick = (e: MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
    };
    const unblockClick = () =>
      window.removeEventListener("click", blockClick, true);

    const stop = () => {
      start = null;
      dragging = false;
      delete el.dataset.dragging;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    const onMove = (e: MouseEvent) => {
      // 창 밖에서 버튼을 뗀 경우
      if (!start || e.buttons === 0) return stop();
      const dx = e.clientX - start.x;
      if (!dragging) {
        if (Math.abs(dx) < DRAG_THRESHOLD) return;
        dragging = true;
        el.dataset.dragging = "true";
      }
      el.scrollLeft = start.scrollLeft - dx;
    };
    const onUp = () => {
      if (dragging) {
        window.addEventListener("click", blockClick, true);
        clickTimer = setTimeout(unblockClick, 0);
      }
      stop();
    };
    const onDown = (e: MouseEvent) => {
      // 왼쪽 버튼만. target이 el 자신이면 스크롤바를 잡은 것이다
      if (e.button !== 0 || e.target === el) return;
      if (el.scrollWidth <= el.clientWidth) return;
      start = { x: e.clientX, scrollLeft: el.scrollLeft };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    };

    el.addEventListener("mousedown", onDown);
    return () => {
      el.removeEventListener("mousedown", onDown);
      clearTimeout(clickTimer);
      unblockClick();
      stop();
    };
  }, [ref]);
}

interface WeekGridProps {
  /** 이 날짜가 속한 주(일~토)를 보여준다 */
  date: string;
  /** key가 바뀌면 해당 날짜 칸이 맨 왼쪽에 오도록 가로 스크롤한다 ("오늘" 버튼·달력 선택) */
  focusDay: { date: string; key: number };
  openTime: string;
  closeTime: string;
  boxSettings: BoxSettings;
  staff: Profile[];
  reservations: ReservationFull[];
  canCreate: boolean;
  onSlotClick: (date: string, startTime: string, staffId: string | null) => void;
  onDayClick: (date: string) => void;
  onReservationClick: (reservation: ReservationFull) => void;
}

/** 주간뷰(일~토) — 일간뷰와 같은 시간축 그리드를 요일 수만큼 옆으로 이어 붙여, 스크롤하며 빈 시간을 바로 확인할 수 있게 한다 */
export function WeekGrid({
  date,
  focusDay,
  openTime,
  closeTime,
  boxSettings,
  staff,
  reservations,
  canCreate,
  onSlotClick,
  onDayClick,
  onReservationClick,
}: WeekGridProps) {
  const days = weekDays(date);
  const weekStart = days[0];

  const today = kstDateString();
  const scrollRef = useRef<HTMLDivElement>(null);
  useDragScroll(scrollRef);

  const handledFocusKey = useRef(focusDay.key);
  // 마지막으로 스크롤 위치를 맞춘 날짜·주 (null = 아직 한 번도 안 맞춤)
  const shown = useRef<{ date: string; weekStart: string } | null>(null);

  // 처음 열 때는 기준 날짜(로그인 직후엔 오늘), 그 뒤로는 "오늘"·달력에서 고른 날짜나 오늘로
  // 돌아온 경우 그 날짜 칸을 고정 시간축 바로 옆(맨 왼쪽)으로 옮긴다. 그 외에 주가 바뀌면
  // 일요일부터 보여준다. 일요일이 먼저 보였다가 움직이지 않도록 화면에 그려지기 전에 처리한다.
  useLayoutEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;
    const scrollToDay = (day: string) => {
      const dayEl = scrollEl.querySelector<HTMLElement>(`[data-day="${day}"]`);
      if (!dayEl) return false;
      scrollEl.scrollLeft +=
        dayEl.getBoundingClientRect().left -
        scrollEl.getBoundingClientRect().left -
        AXIS_WIDTH;
      return true;
    };

    const prev = shown.current;
    shown.current = { date, weekStart };
    // 다른 주로 이동하는 중이면 그 주가 그려진 뒤(다음 실행) 처리한다
    if (focusDay.key !== handledFocusKey.current && scrollToDay(focusDay.date)) {
      handledFocusKey.current = focusDay.key;
      return;
    }
    if (!prev || (prev.date !== date && date === kstDateString())) {
      scrollToDay(date);
    } else if (prev.weekStart !== weekStart) {
      scrollEl.scrollLeft = 0;
    }
  }, [date, weekStart, focusDay]);

  const startMin = timeToMinutes(openTime);
  // 마감시간을 넘겨 끝나는 예약이 한 주 중 하루라도 있으면 그만큼 전체 그리드를 늘린다.
  const latestReservationEnd = reservations
    .filter((r) => days.includes(r.date))
    .reduce((max, r) => Math.max(max, timeToMinutes(String(r.end_time).slice(0, 5))), 0);
  const endMin = Math.max(
    timeToMinutes(closeTime),
    startMin + 60,
    latestReservationEnd
  );
  const totalMin = endMin - startMin;

  const hourMarks: number[] = [];
  for (let m = startMin; m < endMin; m += 60) hourMarks.push(m);

  return (
    // 가로/세로 스크롤을 이 박스 안에서만 가둔다. 높이(h-full)까지 화면에 보이는 만큼으로
    // 제한해야 가로 스크롤바가 (내용 전체 높이 맨 아래가 아니라) 지금 보이는 화면 바로 아래에
    // 생겨서, 아래로 스크롤하지 않고도 바로 옆으로 이동할 수 있다.
    <div
      ref={scrollRef}
      className="calendar-scroll h-full w-full overflow-auto select-none data-dragging:cursor-grabbing data-dragging:**:cursor-grabbing"
    >
      <div className="flex min-w-fit">
      {/* 시간축 (전체 요일 공용, 스크롤해도 왼쪽에 고정) */}
      <div className="sticky left-0 z-20 w-14 shrink-0 border-r bg-background">
        <div className="h-[72px] border-b" />
        <div className="relative" style={{ height: totalMin * PX_PER_MIN }}>
          {hourMarks.map((m) => (
            <span
              key={m}
              className="absolute right-1.5 -translate-y-1/2 text-xs text-muted-foreground"
              style={{ top: (m - startMin) * PX_PER_MIN }}
            >
              {formatKoreanTime(minutesToTime(m)).replace(":00", "")}
            </span>
          ))}
        </div>
      </div>

      {/* 요일별 그룹 */}
      {days.map((day, i) => {
        const weekday = new Date(`${day}T00:00:00`).getDay();
        const dayReservations = reservations.filter((r) => r.date === day);
        const hasUnassigned = dayReservations.some((r) => !r.staff_id);
        const columns: Array<{ id: string | null; label: string }> = [
          ...staff.map((s) => ({ id: s.id, label: `${s.name}${s.emoji}` })),
          ...(hasUnassigned ? [{ id: null, label: "미지정" }] : []),
        ];
        if (columns.length === 0) columns.push({ id: null, label: "미지정" });

        return (
          <div
            key={day}
            data-day={day}
            className={cn(
              "border-r-2",
              i === days.length - 1 && "border-r-0"
            )}
          >
            {/* 날짜 헤더 — 그 날의 담당자 열 전체 폭에 걸쳐 한 번만 표기 */}
            <button
              type="button"
              onClick={() => onDayClick(day)}
              className="glass-toolbar sticky top-0 z-10 flex h-10 w-full items-center justify-center gap-1.5 border-b px-1 text-sm hover:bg-accent"
              style={{ width: COLUMN_WIDTH * columns.length }}
            >
              <span
                className={cn(
                  "text-xs",
                  weekday === 6 && "text-blue-500",
                  weekday === 0 && "text-red-500",
                  weekday > 0 && weekday < 6 && "text-muted-foreground"
                )}
              >
                {DAY_LABELS[weekday]}
              </span>
              <span
                className={cn(
                  "font-semibold",
                  day === today &&
                    "flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"
                )}
              >
                {Number(day.slice(8))}
              </span>
            </button>

            {/* 담당자별 열 (날짜는 위에서 한 번만, 여기는 담당자명만) */}
            <div className="flex">
              {columns.map((column) => {
                const items = dayReservations.filter((r) =>
                  column.id === null ? !r.staff_id : r.staff_id === column.id
                );
                return (
                  <Fragment key={column.id ?? "none"}>
                    <div
                      className="shrink-0 border-r last:border-r-0"
                      style={{ width: COLUMN_WIDTH }}
                    >
                      <div className="sticky top-10 z-10 flex h-8 items-center justify-center truncate border-b bg-background px-1 text-xs text-muted-foreground">
                        {column.label}
                      </div>
                      <div className="relative" style={{ height: totalMin * PX_PER_MIN }}>
                      {/* 30분 슬롯 (빈 시간 클릭) */}
                      {Array.from(
                        { length: Math.ceil(totalMin / SLOT_MINUTES) },
                        (_, si) => {
                          const slotStart = startMin + si * SLOT_MINUTES;
                          return (
                            <div
                              key={si}
                              className={cn(
                                "absolute inset-x-0 border-b border-dashed border-border/60",
                                si % 2 === 1 && "border-solid",
                                canCreate && "cursor-pointer hover:bg-accent/40"
                              )}
                              style={{
                                top: si * SLOT_MINUTES * PX_PER_MIN,
                                height: SLOT_MINUTES * PX_PER_MIN,
                              }}
                              onClick={() =>
                                canCreate &&
                                onSlotClick(day, minutesToTime(slotStart), column.id)
                              }
                            />
                          );
                        }
                      )}

                      {/* 예약 박스 */}
                      {items.map((reservation) => {
                        const top =
                          (timeToMinutes(
                            String(reservation.start_time).slice(0, 5)
                          ) -
                            startMin) *
                          PX_PER_MIN;
                        const height = Math.max(
                          (timeToMinutes(
                            String(reservation.end_time).slice(0, 5)
                          ) -
                            timeToMinutes(
                              String(reservation.start_time).slice(0, 5)
                            )) *
                            PX_PER_MIN,
                          30
                        );
                        return (
                          <ReservationBox
                            key={reservation.id}
                            reservation={reservation}
                            boxSettings={boxSettings}
                            style={{ top, height }}
                            onClick={() => onReservationClick(reservation)}
                          />
                        );
                      })}
                    </div>
                  </div>
                </Fragment>
              );
            })}
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
