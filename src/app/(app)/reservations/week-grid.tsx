"use client";

import { Fragment, useEffect, useRef } from "react";
import { SLOT_MINUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  formatKoreanTime,
  minutesToTime,
  timeToMinutes,
  toDateString,
  todayString,
} from "@/lib/time";
import type { ReservationFull } from "@/lib/data/reservations";
import type { BoxSettings, Profile } from "@/lib/types";
import { PX_PER_MIN, ReservationBox } from "./day-grid";

// 월요일 시작 (일요일이 마지막)
const DAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];
/** 요일당 담당자 1열 너비 — 일간뷰처럼 옆으로 스크롤해서 여러 날을 이어 보게 고정폭으로 둔다 */
const COLUMN_WIDTH = 144;
/** 왼쪽 고정 시간축 너비(w-14, 56px) — 자동 스크롤 위치 계산에 필요 */
const AXIS_WIDTH = 56;

interface WeekGridProps {
  date: string;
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

/** 주간뷰 — 일간뷰와 같은 시간축 그리드를 요일 수만큼 옆으로 이어 붙여, 스크롤하며 빈 시간을 바로 확인할 수 있게 한다 */
export function WeekGrid({
  date,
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
  const base = new Date(`${date}T00:00:00`);
  const weekStart = new Date(base);
  // getDay(): 일=0 ~ 토=6 → 월요일까지 거슬러 올라간 일수
  weekStart.setDate(base.getDate() - ((base.getDay() + 6) % 7));

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return toDateString(d);
  });

  const today = todayString();
  const todayRef = useRef<HTMLDivElement>(null);

  // 오늘이 이번 주에 있으면, 오늘 칸이 왼쪽 고정 시간축 바로 옆(뷰의 맨 왼쪽)에
  // 오도록 스크롤한다. (왼쪽으로 스크롤하면 지난 요일, 오른쪽으로 스크롤하면 남은
  // 요일을 보게 됨) — scrollIntoView는 sticky 시간축을 고려하지 않아 살짝 어긋나게
  // 스크롤되므로(지난 요일 일부가 시간축 옆에 잘려 보임), 좌표를 직접 계산한다.
  useEffect(() => {
    const el = todayRef.current;
    const scrollEl = el?.closest<HTMLElement>(".calendar-scroll");
    if (!el || !scrollEl) return;
    const target =
      scrollEl.scrollLeft +
      (el.getBoundingClientRect().left - scrollEl.getBoundingClientRect().left) -
      AXIS_WIDTH;
    scrollEl.scrollLeft = Math.max(0, target);
  }, [date]);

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
    <div className="calendar-scroll h-full w-full overflow-auto">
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
            ref={day === today ? todayRef : undefined}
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
                  i === 5 && "text-blue-500",
                  i === 6 && "text-red-500",
                  i < 5 && "text-muted-foreground"
                )}
              >
                {DAY_LABELS[i]}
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
