import { useMemo, useRef, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, MapPin, Clock, AlignLeft, EyeOff } from "lucide-react";
import { TimetableBlock } from "../../hooks";
import {
  DAYS,
  getBlockStyle,
  layoutBlocks,
  getDayColorClass,
  timeToMinutes,
  computeCommonFreeSlots,
  type TimetableViewMode,
  type FreeTimeSlot,
} from "../../utils/timetableUtils";
import { useTimetableLayout } from "../../hooks/features/useTimetableLayout";
import { useToast } from "../../context/ToastContext";

interface TimetableGridProps {
  myBlocks: TimetableBlock[];
  partnerBlocks: TimetableBlock[];
  viewMode: TimetableViewMode;
  onBlockClick: (block: TimetableBlock) => void;
  onAddBlock: (dayOfWeek?: number, defaultHour?: number) => void;
  onOpenSettings?: () => void;
  isPartnerView: boolean;
  partnerName?: string;
  startHour: number;
  endHour: number;
  compressionMode: "none" | "compact" | "more_compact";
  weekStart: "sunday" | "monday";
  visibleDays: number[];
  isExporting?: boolean;
  gridRef?: React.RefObject<HTMLDivElement | null>;
  showTime?: boolean;
  showPlace?: boolean;
  showMemo?: boolean;
  fitToScreen?: boolean;
  blockHeightMode?: "narrow" | "normal" | "wide";
  selectedTimetableName?: string;
}

// ──────────────────────────────────────────────
// 컴포넌트
// ──────────────────────────────────────────────

const TimetableGrid = ({
  myBlocks,
  partnerBlocks,
  viewMode,
  onBlockClick,
  onAddBlock,
  onOpenSettings,
  isPartnerView,
  partnerName,
  startHour,
  endHour,
  compressionMode,
  weekStart,
  visibleDays,
  isExporting = false,
  gridRef,
  showTime = true,
  showPlace = true,
  showMemo = false,
  fitToScreen = false,
  blockHeightMode = "normal",
  selectedTimetableName,
}: TimetableGridProps) => {
  const { showToast } = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const isTogetherMode = viewMode === "together";
  const isEditable = viewMode === "my";

  const blocks = useMemo(() => {
    if (viewMode === "my") return myBlocks;
    if (viewMode === "partner") return partnerBlocks;
    return [...myBlocks, ...partnerBlocks];
  }, [viewMode, myBlocks, partnerBlocks]);

  const myBlockIds = useMemo(
    () => new Set(myBlocks.map((b) => b.id)),
    [myBlocks],
  );

  const {
    isMobile,
    currentTime,
    todayDow,
    hourHeights,
    totalHeight,
    getMinuteY,
    hiddenBlocks,
    hiddenBlocksCount,
    hours,
  } = useTimetableLayout({
    blocks,
    startHour,
    endHour,
    blockHeightMode: blockHeightMode || "normal",
    compressionMode,
    isExporting: isExporting || false,
    visibleDays,
  });

  const isMobileTogether = isMobile && isTogetherMode && !isExporting;

  const orderedDays = useMemo(() => {
    return weekStart === "monday"
      ? [1, 2, 3, 4, 5, 6, 0]
      : [0, 1, 2, 3, 4, 5, 6];
  }, [weekStart]);

  const activeDays = useMemo(() => {
    return orderedDays.filter((d) => visibleDays.includes(d));
  }, [orderedDays, visibleDays]);

  const yesterdayDow = todayDow === -1 ? -1 : (todayDow + 6) % 7;
  const tomorrowDow = todayDow === -1 ? -1 : (todayDow + 1) % 7;

  const displayDays = useMemo(() => {
    if (!isMobileTogether || todayDow === -1 || activeDays.length <= 1) {
      return activeDays;
    }

    const startTarget = activeDays.includes(yesterdayDow)
      ? yesterdayDow
      : activeDays.includes(todayDow)
        ? todayDow
        : activeDays[0];
    const startIdx = activeDays.indexOf(startTarget);
    if (startIdx <= 0) return activeDays;
    return [...activeDays.slice(startIdx), ...activeDays.slice(0, startIdx)];
  }, [isMobileTogether, todayDow, yesterdayDow, activeDays]);

  const blocksByDay = useMemo(() => {
    return DAYS.map((_, dayIdx) => {
      const dayBlocks = blocks.filter((b) => b.day_of_week === dayIdx);
      return layoutBlocks(dayBlocks);
    });
  }, [blocks]);

  const freeSlotsByDay = useMemo(() => {
    if (
      !isTogetherMode ||
      (myBlocks.length === 0 && partnerBlocks.length === 0)
    ) {
      return DAYS.map(() => [] as FreeTimeSlot[]);
    }
    const rangeStartMin = startHour * 60;
    const rangeEndMin = endHour * 60;
    return DAYS.map((_, dayIdx) =>
      computeCommonFreeSlots(
        myBlocks,
        partnerBlocks,
        dayIdx,
        rangeStartMin,
        rangeEndMin,
        60,
      ),
    );
  }, [isTogetherMode, myBlocks, partnerBlocks, startHour, endHour]);

  const handleHiddenBadgeClick = () => {
    if (hiddenBlocks.length === 0) return;
    const preview = hiddenBlocks.slice(0, 2).map((b) => {
      if (!visibleDays.includes(b.day_of_week)) {
        return `${DAYS[b.day_of_week]}요일(숨김 요일) '${b.title}'`;
      }
      return `${DAYS[b.day_of_week]} ${b.start_time}~${b.end_time} '${b.title}'`;
    });
    const suffix =
      hiddenBlocks.length > 2 ? ` 외 ${hiddenBlocks.length - 2}건` : "";
    showToast(
      `${preview.join(", ")}${suffix} 일정이 표시 범위 밖에 있어요.`,
      "info",
    );
    onOpenSettings?.();
  };

  // 오늘(또는 공강 모바일 어제·오늘·내일) 요일 열로 초기 스크롤
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (isMobileTogether) {
      requestAnimationFrame(() => {
        el.scrollLeft = 0;
      });
      return;
    }

    const activeIdx = displayDays.indexOf(todayDow);
    if (activeIdx === -1 || activeIdx === 0) return;

    requestAnimationFrame(() => {
      const timeColWidth = 48;
      const dayWidth = (el.scrollWidth - timeColWidth) / displayDays.length;
      el.scrollLeft = dayWidth * activeIdx - timeColWidth / 2;
    });
  }, [todayDow, displayDays, isMobileTogether]);

  return (
    <div
      ref={gridRef}
      className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-[0_10px_40px_rgba(0,0,0,0.03)]"
    >
      {/* ── 빈 시간표 온보딩 오버레이 ── */}
      {blocks.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-[60] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center gap-3 rounded-[24px] border border-gray-100 bg-white/95 p-6 text-center shadow-[0_10px_40px_rgba(0,0,0,0.08)] backdrop-blur-md sm:p-8"
          >
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-gray-50">
              <span className="text-2xl opacity-40">📝</span>
            </div>
            <div>
              <p className="text-sm font-bold text-gray-400">
                {isTogetherMode
                  ? "나와 상대방의 시간표가 모두 비어있어요"
                  : isPartnerView
                    ? selectedTimetableName
                      ? `${partnerName}님의 '${selectedTimetableName}' 시간표가 비어있어요`
                      : `${partnerName}님의 시간표가 비어있어요`
                    : selectedTimetableName
                      ? `'${selectedTimetableName}'에 등록된 일정이 없어요`
                      : "등록된 시간표가 없어요"}
              </p>
              {isEditable && (
                <p className="mt-1.5 text-xs font-bold text-gray-400 sm:text-sm">
                  시간표를 탭하여 스케줄을 등록하세요
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* 숨겨진 블록 경고 뱃지 */}
      <AnimatePresence>
        {hiddenBlocksCount > 0 && blocks.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="export-hide absolute top-12 left-1/2 z-40 -translate-x-1/2"
          >
            <button
              type="button"
              onClick={handleHiddenBadgeClick}
              className="flex cursor-pointer items-center gap-1.5 rounded-full bg-gray-800/85 px-3.5 py-2 text-[10px] font-semibold whitespace-nowrap text-white shadow-[0_4px_12px_rgba(0,0,0,0.15)] backdrop-blur-sm transition-all hover:bg-gray-900 active:scale-95 sm:text-xs"
            >
              <EyeOff size={12} strokeWidth={3} />
              {hiddenBlocksCount}개의 일정이 숨겨져 있어요
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 모바일 3일치 슬라이드 안내 */}
      {isMobileTogether && displayDays.length > 3 && (
        <div className="export-hide flex shrink-0 items-center justify-between border-b border-gray-50 bg-gray-50/60 px-3 py-1 text-[10px] font-bold text-gray-400">
          <span></span>
          <span>좌우로 밀어 더 보기 →</span>
        </div>
      )}

      {/*
        ─────────────────────────────────────────────────
        단일 스크롤 컨테이너:
          - overflow: auto  → 세로·가로 동시 스크롤
          - 헤더 행: sticky top-0   → 세로 스크롤 시 고정
          - 시간 열: sticky left-0  → 가로 스크롤 시 고정
          - 코너 셀: sticky top-0 left-0, z-index 최상위
        ─────────────────────────────────────────────────
      */}
      <div
        ref={containerRef}
        style={isMobileTogether ? { scrollPaddingLeft: 32 } : undefined}
        className={`flex-1 ${
          isMobileTogether
            ? "snap-x snap-mandatory overflow-auto"
            : fitToScreen
              ? "overflow-x-hidden overflow-y-auto"
              : "overflow-auto"
        } custom-scrollbar`}
      >
        <div
          style={
            isMobileTogether
              ? displayDays.length <= 3
                ? { width: "100%", minWidth: "100%" }
                : {
                    width: `calc(32px + (100% - 32px) * ${displayDays.length / 3})`,
                  }
              : fitToScreen
                ? { width: "100%", minWidth: "100%" }
                : { minWidth: 48 + displayDays.length * 80 }
          }
        >
          {/* ── 요일 헤더 (sticky top) ── */}
          <div className="sticky top-0 z-50 flex border-b border-gray-50 bg-white">
            {/* 좌상단 코너 — sticky left AND sticky top */}
            <div className="sticky left-0 z-50 w-8 shrink-0 border-r border-gray-50 bg-white" />

            {displayDays.map((dayIdx) => {
              const relLabel = isMobileTogether
                ? dayIdx === yesterdayDow
                  ? "어제"
                  : dayIdx === todayDow
                    ? "오늘"
                    : dayIdx === tomorrowDow
                      ? "내일"
                      : null
                : null;
              return (
                <div
                  key={dayIdx}
                  className={`flex-1 border-r border-gray-50 py-1 text-center last:border-r-0 ${
                    isMobileTogether ? "snap-start" : ""
                  }`}
                  style={
                    isMobileTogether || fitToScreen ? {} : { minWidth: 80 }
                  }
                >
                  <div className="flex items-center justify-center gap-1">
                    <span
                      className={`text-xs font-black ${getDayColorClass(dayIdx, todayDow)}`}
                    >
                      {DAYS[dayIdx]}
                    </span>
                    {relLabel && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[8px] leading-tight font-black ${
                          dayIdx === todayDow
                            ? "bg-rose-50 text-rose-500"
                            : "bg-gray-100 text-gray-400"
                        }`}
                      >
                        {relLabel}
                      </span>
                    )}
                  </div>
                  {!relLabel && dayIdx === todayDow && (
                    <div className="mx-auto h-1 w-1 rounded-full bg-rose-400" />
                  )}
                </div>
              );
            })}
          </div>

          {/* ── 그리드 본체 ── */}
          <div className="flex" style={{ height: totalHeight }}>
            {/* 시간 레이블 열 (sticky left) */}
            <div className="sticky left-0 z-40 w-8 shrink-0 border-r border-gray-50 bg-white">
              <div className="relative h-full">
                {hours.map((h) => (
                  <div
                    key={h}
                    className="absolute flex w-full items-center justify-end pr-2"
                    style={{
                      top: `${getMinuteY(h * 60)}px`,
                      transform:
                        h === startHour
                          ? "translateY(0)"
                          : h === endHour
                            ? "translateY(-100%)"
                            : "translateY(-50%)",
                    }}
                  >
                    <span className="text-[9px] font-bold text-gray-500 tabular-nums">
                      {String(h).padStart(2, "0")}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 요일 열들 */}
            {displayDays.map((dayIdx) => {
              const dayLayout = blocksByDay[dayIdx];
              const dayFreeSlots = freeSlotsByDay[dayIdx];
              const isToday = dayIdx === todayDow;

              return (
                <div
                  key={dayIdx}
                  className={`relative flex-1 border-r border-gray-50 last:border-r-0 ${
                    isMobileTogether ? "snap-start" : ""
                  } ${!isEditable ? "cursor-default" : "cursor-pointer"} ${
                    isToday
                      ? "bg-rose-50/20"
                      : hoveredDay === dayIdx
                        ? "bg-gray-50/50"
                        : ""
                  }`}
                  style={
                    isMobileTogether || fitToScreen ? {} : { minWidth: 80 }
                  }
                  onMouseEnter={() => setHoveredDay(dayIdx)}
                  onMouseLeave={() => setHoveredDay(null)}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("[data-block]"))
                      return;
                    if (isEditable) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const y = e.clientY - rect.top;
                      let accumulatedY = 0;
                      let clickedHour = startHour;
                      for (let i = 0; i < hourHeights.length; i++) {
                        if (
                          y >= accumulatedY &&
                          y < accumulatedY + hourHeights[i]
                        ) {
                          clickedHour = startHour + i;
                          break;
                        }
                        accumulatedY += hourHeights[i];
                      }
                      if (y >= totalHeight) clickedHour = endHour - 1;
                      onAddBlock(dayIdx, clickedHour);
                    }
                  }}
                >
                  {/* 수평 시간선 */}
                  {hours.map((h) => (
                    <div
                      key={h}
                      className="absolute w-full border-t border-gray-50"
                      style={{ top: `${getMinuteY(h * 60)}px` }}
                    />
                  ))}

                  {/* 현재 시각 표시선 (오늘 요일에만) */}
                  {isToday &&
                    currentTime >= startHour * 60 &&
                    currentTime <= endHour * 60 && (
                      <div
                        className="export-hide pointer-events-none absolute z-30 w-full border-t-[1.5px] border-rose-500"
                        style={{
                          top: `${getMinuteY(currentTime)}px`,
                        }}
                      >
                        <div className="absolute -top-[3px] -left-1 h-[5px] w-[5px] rounded-full bg-rose-500" />
                      </div>
                    )}

                  {/* 공통 공강 하이라이트 (함께 보기 모드: 60분 이상 연속 공강만 부드럽게 표시) */}
                  {isTogetherMode &&
                    dayFreeSlots.map((slot) => {
                      const top = getMinuteY(slot.start_min);
                      const height = getMinuteY(slot.end_min) - top;
                      if (height <= 8) return null;
                      return (
                        <div
                          key={`free-${dayIdx}-${slot.start_min}`}
                          className="pointer-events-none absolute inset-x-0.5 z-[1] flex flex-col items-center justify-center rounded-lg border-y border-emerald-100/80 bg-emerald-50/55 px-1 text-center"
                          style={{ top, height }}
                        >
                          {height >= 44 && (
                            <span className="text-[9px] leading-tight font-black text-emerald-600/85">
                              공강
                            </span>
                          )}
                          {height >= 64 && (
                            <span className="text-[8px] leading-tight font-bold text-emerald-500/80 tabular-nums">
                              {slot.start_time}~{slot.end_time}
                            </span>
                          )}
                        </div>
                      );
                    })}

                  {/* 블록들 */}
                  {dayLayout.map(({ block, col, cols }) => {
                    const style = getBlockStyle(
                      block,
                      startHour,
                      endHour,
                      getMinuteY,
                    );
                    if (!style.visible) return null;

                    const widthPct = 100 / cols;
                    const leftPct = col * widthPct;
                    const durationMin =
                      timeToMinutes(block.end_time) -
                      timeToMinutes(block.start_time);
                    const isShort = durationMin < 45;
                    const isMine = myBlockIds.has(block.id);
                    const ownerLabel = isMine
                      ? "나"
                      : (partnerName || "상대").slice(0, 3);

                    return (
                      <motion.div
                        key={block.id}
                        data-block="true"
                        whileHover={{ scale: 1.02, zIndex: 20 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onBlockClick(block);
                        }}
                        className="absolute cursor-pointer overflow-hidden rounded-xl shadow-sm"
                        style={{
                          top: style.top,
                          height: style.height,
                          left: `${leftPct + 1}%`,
                          width: `${widthPct - 2}%`,
                          backgroundColor:
                            isTogetherMode && !isMine
                              ? block.color + "28"
                              : block.color + "40",
                          borderTop:
                            isTogetherMode && !isMine
                              ? `1px dashed ${block.color}`
                              : "none",
                          borderRight:
                            isTogetherMode && !isMine
                              ? `1px dashed ${block.color}`
                              : "none",
                          borderBottom:
                            isTogetherMode && !isMine
                              ? `1px dashed ${block.color}`
                              : "none",
                          borderLeft: `3px solid ${block.color}`,
                          zIndex: 10,
                        }}
                      >
                        <div className="flex h-full flex-col justify-start overflow-hidden p-1.5">
                          <div className="flex items-start justify-between gap-1">
                            <p className="truncate text-[10px] leading-tight font-black text-gray-800">
                              {block.title}
                            </p>
                            {isTogetherMode && (
                              <span
                                className={`shrink-0 rounded px-1 py-0.5 text-[8px] leading-tight font-black ${
                                  isMine
                                    ? "bg-white/85 text-rose-500"
                                    : "bg-white/85 text-gray-600"
                                }`}
                              >
                                {ownerLabel}
                              </span>
                            )}
                          </div>
                          {!isShort && (
                            <>
                              {showTime && (
                                <p className="mt-0.5 flex items-center gap-0.5 truncate text-[9px] font-bold text-gray-700">
                                  <Clock size={8} className="shrink-0" />
                                  <span className="truncate">
                                    {block.start_time}–{block.end_time}
                                  </span>
                                </p>
                              )}
                              {showPlace &&
                                block.place_name &&
                                !(isMobileTogether && cols > 1) && (
                                  <p className="mt-0.5 flex items-center gap-0.5 overflow-hidden text-[9px] font-bold text-gray-600">
                                    <MapPin size={8} className="shrink-0" />
                                    <span className="truncate">
                                      {block.place_name}
                                    </span>
                                  </p>
                                )}
                              {showMemo &&
                                block.memo &&
                                !(isMobileTogether && cols > 1) && (
                                  <p className="mt-0.5 flex items-center gap-0.5 overflow-hidden text-[9px] font-bold text-gray-600">
                                    <AlignLeft size={8} className="shrink-0" />
                                    <span className="truncate">
                                      {block.memo}
                                    </span>
                                  </p>
                                )}
                            </>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}

                  {/* 빈 요일에 추가 힌트 (내 시간표일 때만) */}
                  {isEditable && (
                    <>
                      {/* 모바일 친화적인 상시 힌트 */}
                      {dayLayout.length === 0 && (
                        <div className="export-hide pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 text-gray-200">
                          <Plus size={16} />
                        </div>
                      )}

                      {/* 호버 힌트 */}
                      <AnimatePresence>
                        {hoveredDay === dayIdx &&
                          dayLayout.filter(
                            (d) =>
                              d.block &&
                              getBlockStyle(
                                d.block,
                                startHour,
                                endHour,
                                getMinuteY,
                              ).visible,
                          ).length === 0 && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
                            >
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-400/80 shadow-lg">
                                <Plus size={14} className="text-white" />
                              </div>
                            </motion.div>
                          )}
                      </AnimatePresence>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TimetableGrid;
