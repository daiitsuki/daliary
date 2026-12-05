import { useMemo, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Repeat } from "lucide-react";
import { Schedule } from "../../hooks";

interface CalendarGridProps {
  currentDate: Date;
  direction: number;
  schedules: Schedule[];
  selectedDate: Date;
  isDateSelected: boolean;
  onDayClick: (day: number, month: number, year: number) => void;
  onMonthChange: (offset: number) => void;
  onAddSchedule: () => void;
  today: Date;
}

const calendarVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? "100%" : "-100%",
    opacity: 0,
  }),
  center: {
    zIndex: 1,
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    zIndex: 0,
    x: direction < 0 ? "100%" : "-100%",
    opacity: 0,
  }),
};

// Helper to format date as YYYY-MM-DD
const formatDateStr = (year: number, month: number, day: number) => {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(
    2,
    "0",
  )}`;
};

const WeekRow = memo(
  ({
    days,
    schedules,
    onDayClick,
    selectedDate,
    isDateSelected,
    today,
  }: {
    days: any[];
    schedules: Schedule[];
    onDayClick: (d: number, m: number, y: number) => void;
    selectedDate: Date;
    isDateSelected: boolean;
    today: Date;
  }) => {
    // 1. Identify Week Range
    const weekStart = days[0];
    const weekEnd = days[6];
    const weekStartStr = formatDateStr(
      weekStart.year,
      weekStart.month,
      weekStart.day,
    );
    const weekEndStr = formatDateStr(weekEnd.year, weekEnd.month, weekEnd.day);

    // 2. Filter schedules in this week
    const weekSchedules = useMemo(() => {
      return schedules
        .filter((s) => s.end_date >= weekStartStr && s.start_date <= weekEndStr)
        .sort((a, b) => {
          // Sort by start date, then by duration (longer first)
          if (a.start_date !== b.start_date)
            return a.start_date.localeCompare(b.start_date);
          const durA =
            new Date(a.end_date).getTime() - new Date(a.start_date).getTime();
          const durB =
            new Date(b.end_date).getTime() - new Date(b.start_date).getTime();
          return durB - durA;
        });
    }, [schedules, weekStartStr, weekEndStr]);

    // 3. Allocate Slots
    // We map each visual schedule item to a "lane" index (0, 1, 2...)
    const visibleItems = useMemo(() => {
      const lanes: string[] = []; // stores the end_date of the last item in this lane
      const items: any[] = [];

      weekSchedules.forEach((s) => {
        // Determine columns (0-6)
        let startCol = 0;
        let endCol = 6;

        // Find precise start col
        if (s.start_date >= weekStartStr) {
          // We can't just use day index because of month boundaries
          // Instead, find the matching day object in 'days' array
          const idx = days.findIndex(
            (d) => formatDateStr(d.year, d.month, d.day) === s.start_date,
          );
          if (idx !== -1) startCol = idx;
        }

        // Find precise end col
        if (s.end_date <= weekEndStr) {
          const idx = days.findIndex(
            (d) => formatDateStr(d.year, d.month, d.day) === s.end_date,
          );
          if (idx !== -1) endCol = idx;
        }

        // Check for free lane
        let laneIndex = -1;
        for (let i = 0; i < lanes.length; i++) {
          // We need a gap? Usually no, but dates are inclusive.
          // If last item ended on '2024-01-01', next item can start on '2024-01-02'.
          // Comparing strings: if lanes[i] < s.start_date
          if (lanes[i] < s.start_date) {
            laneIndex = i;
            break;
          }
        }

        if (laneIndex === -1) {
          laneIndex = lanes.length;
          lanes.push(s.end_date);
        } else {
          lanes[laneIndex] = s.end_date;
        }

        // Visual Properties
        const isStart = s.start_date >= weekStartStr;
        const isEnd = s.end_date <= weekEndStr;
        const colSpan = endCol - startCol + 1;

        items.push({
          ...s,
          laneIndex,
          startCol,
          colSpan,
          isStart,
          isEnd,
        });
      });

      return items;
    }, [weekSchedules, days, weekStartStr, weekEndStr]);

    // Max visible lanes (rest handled by "+N" indicator on each day cell)
    const MAX_LANES = 3;

    const hiddenCountByCol = useMemo(() => {
      const counts = [0, 0, 0, 0, 0, 0, 0];
      visibleItems.forEach((item) => {
        if (item.laneIndex >= MAX_LANES) {
          for (let c = item.startCol; c < item.startCol + item.colSpan; c++) {
            if (c >= 0 && c < 7) counts[c]++;
          }
        }
      });
      return counts;
    }, [visibleItems]);

    return (
      <div className="relative grid grid-cols-7 overflow-hidden bg-white">
        {/* Background Layer: Day Cells */}
        {days.map((dateObj, colIdx) => {
          const { day, month, year, currentMonth } = dateObj;
          const dStr = formatDateStr(year, month, day);
          const hiddenCount = hiddenCountByCol[colIdx];

          const isActive =
            isDateSelected &&
            selectedDate.getDate() === day &&
            selectedDate.getMonth() === month &&
            selectedDate.getFullYear() === year;

          const isToday =
            today.getDate() === day &&
            today.getMonth() === month &&
            today.getFullYear() === year;

          // Check if there is a holiday on this day
          const isHoliday = schedules.some(
            (s) =>
              s.id.startsWith("holiday-") &&
              s.start_date <= dStr &&
              s.end_date >= dStr,
          );

          return (
            <div
              key={`bg-${dStr}`}
              onClick={() => onDayClick(day, month, year)}
              className={`group relative h-24 cursor-pointer border-r border-b border-gray-50/30 transition-all sm:h-28 ${
                !currentMonth ? "text-opacity-30 bg-gray-50/10" : ""
              } ${isActive ? "bg-rose-50/20" : ""}`}
            >
              {/* Day Number */}
              <div className="absolute top-2 left-1/2 z-10 -translate-x-1/2">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-black transition-all sm:text-[13px] ${
                    isToday
                      ? isActive
                        ? "scale-105 bg-rose-500 text-white shadow-md ring-2 ring-rose-500 ring-offset-1"
                        : "bg-rose-500 text-white shadow-sm"
                      : isActive
                        ? "scale-110 bg-white text-rose-500 shadow-md ring-2 ring-rose-400"
                        : !currentMonth
                          ? "text-gray-300"
                          : isHoliday
                            ? "text-red-500"
                            : "text-gray-600"
                  }`}
                >
                  {day}
                </span>
              </div>

              {hiddenCount > 0 && (
                <span className="absolute top-1.5 right-1 z-10 text-[8px] font-black leading-none text-rose-400">
                  +{hiddenCount}
                </span>
              )}
            </div>
          );
        })}

        {/* Foreground Layer: Schedule Bars */}
        {/* We use a container that sits on top of the grid but respects the column widths */}
        <div className="pointer-events-none absolute inset-0 top-9 px-0.5">
          {/* Render visible items */}
          {visibleItems.map((item) => {
            // Skip if lane is too high to prevent overflow
            if (item.laneIndex >= MAX_LANES) return null;

            return (
              <div
                key={`${item.id}-${weekStartStr}`}
                className="absolute flex h-4 items-center overflow-hidden rounded-md px-1 shadow-sm"
                style={{
                  backgroundColor: item.color,
                  left: `${(item.startCol / 7) * 100}%`,
                  width: `calc(${(item.colSpan / 7) * 100}% - 4px)`, // -4px for gap
                  marginLeft: "2px", // Center in gap
                  top: `${item.laneIndex * 18}px`, // Adjusted for shorter bars (16px + 2px gap)
                  opacity: 0.9,
                  // Border radius logic for continuity
                  borderTopLeftRadius: item.isStart ? "4px" : "0",
                  borderBottomLeftRadius: item.isStart ? "4px" : "0",
                  borderTopRightRadius: item.isEnd ? "4px" : "0",
                  borderBottomRightRadius: item.isEnd ? "4px" : "0",
                }}
              >
                <span className="flex w-full items-center gap-0.5 truncate text-[9px] leading-none font-bold text-white drop-shadow-sm">
                  {item.recurrence_type && (
                    <Repeat
                      size={8}
                      strokeWidth={2.5}
                      className={
                        item.colSpan > 1
                          ? "shrink-0 text-white/95"
                          : "hidden sm:inline shrink-0 text-white/95"
                      }
                    />
                  )}
                  <span className="truncate">{item.title}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  },
);

const CalendarGrid = ({
  currentDate,
  direction,
  schedules,
  selectedDate,
  isDateSelected,
  onDayClick,
  onMonthChange,
  onAddSchedule,
  today,
}: CalendarGridProps) => {
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const weeks = useMemo(() => {
    // ... (same as before)
    const firstDay = new Date(year, month, 1).getDay();
    const lastDate = new Date(year, month + 1, 0).getDate();
    const days = [];

    // Previous month filler
    for (let i = firstDay; i > 0; i--) {
      const d = new Date(year, month, 1 - i);
      days.push({
        day: d.getDate(),
        month: d.getMonth(),
        year: d.getFullYear(),
        currentMonth: false,
      });
    }

    // Current month
    for (let i = 1; i <= lastDate; i++) {
      days.push({ day: i, month, year, currentMonth: true });
    }

    // Next month filler
    const totalCells = Math.ceil(days.length / 7) * 7;
    const remaining = totalCells - days.length;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      days.push({
        day: d.getDate(),
        month: d.getMonth(),
        year: d.getFullYear(),
        currentMonth: false,
      });
    }

    // 2. Chunk into weeks
    const chunked = [];
    for (let i = 0; i < days.length; i += 7) {
      chunked.push(days.slice(i, i + 7));
    }
    return chunked;
  }, [year, month]);

  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-[24px] border border-gray-100/50 bg-white px-1.5 pt-3 pb-1.5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] sm:rounded-[32px] sm:p-5 sm:pt-3">
      {/* Header Days */}
      <div className="grid grid-cols-7 border-b border-gray-50/50 sm:pb-3">
        {["일", "월", "화", "수", "목", "금", "토"].map((d, i) => (
          <div
            key={d}
            className={`text-center text-[11px] font-black tracking-[0.2em] uppercase sm:text-xs ${
              i === 0
                ? "text-rose-400/80"
                : i === 6
                  ? "text-blue-400/80"
                  : "text-gray-400/80"
            }`}
          >
            {d}
          </div>
        ))}
      </div>

      <div className="custom-scrollbar relative flex-1 overflow-x-hidden overflow-y-auto lg:-mr-2 lg:pr-2">
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.div
            key={`${year}-${month}`}
            custom={direction}
            variants={calendarVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              x: { type: "tween", ease: "circOut", duration: 0.3 },
              opacity: { duration: 0.2 },
            }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={1}
            onDragEnd={(_, info) => {
              const swipeThreshold = 50;
              if (info.offset.x > swipeThreshold) {
                onMonthChange(-1);
              } else if (info.offset.x < -swipeThreshold) {
                onMonthChange(1);
              }
            }}
            className="flex transform-gpu touch-pan-y flex-col"
          >
            {weeks.map((weekDays, i) => (
              <WeekRow
                key={i}
                days={weekDays}
                schedules={schedules}
                onDayClick={onDayClick}
                selectedDate={selectedDate}
                isDateSelected={isDateSelected}
                today={today}
              />
            ))}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Add Button */}
      <motion.button
        whileHover={{ scale: 1.05, y: -2 }}
        whileTap={{ scale: 0.95 }}
        onClick={onAddSchedule}
        className="absolute right-5 bottom-5 z-[20] flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-400/20 bg-rose-500 text-white shadow-[0_8px_25px_rgba(244,63,94,0.3)] transition-all hover:bg-rose-600"
      >
        <Plus size={20} strokeWidth={3} />
      </motion.button>
    </div>
  );
};

export default CalendarGrid;
