import { TimetableBlock } from "../hooks";

export type TimetableViewMode = "my" | "partner" | "together";

export interface FreeTimeSlot {
  day_of_week: number;
  start_min: number;
  end_min: number;
  start_time: string;
  end_time: string;
  duration_min: number;
}

export const MAX_TIMETABLES_PER_USER = 5;

export const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

export const getKSTTodayDow = (): number => {
  const now = new Date();
  const kst = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  return kst.getDay();
};

export const timeToMinutes = (time: string): number => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

export const minutesToTime = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

export const computeCommonFreeSlots = (
  myBlocks: TimetableBlock[],
  partnerBlocks: TimetableBlock[],
  dayOfWeek: number,
  rangeStartMin: number,
  rangeEndMin: number,
  minDurationMin = 30,
): FreeTimeSlot[] => {
  if (rangeEndMin <= rangeStartMin) return [];

  const intervals = [...myBlocks, ...partnerBlocks]
    .filter((b) => b.day_of_week === dayOfWeek)
    .map((b) => ({
      start: Math.max(rangeStartMin, timeToMinutes(b.start_time)),
      end: Math.min(rangeEndMin, timeToMinutes(b.end_time)),
    }))
    .filter((it) => it.end > it.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const it of intervals) {
    const prev = merged[merged.length - 1];
    if (prev && it.start <= prev.end) {
      prev.end = Math.max(prev.end, it.end);
    } else {
      merged.push({ ...it });
    }
  }

  const freeSlots: FreeTimeSlot[] = [];
  let cursor = rangeStartMin;

  for (const busy of merged) {
    if (busy.start - cursor >= minDurationMin) {
      freeSlots.push({
        day_of_week: dayOfWeek,
        start_min: cursor,
        end_min: busy.start,
        start_time: minutesToTime(cursor),
        end_time: minutesToTime(busy.start),
        duration_min: busy.start - cursor,
      });
    }
    cursor = Math.max(cursor, busy.end);
  }

  if (rangeEndMin - cursor >= minDurationMin) {
    freeSlots.push({
      day_of_week: dayOfWeek,
      start_min: cursor,
      end_min: rangeEndMin,
      start_time: minutesToTime(cursor),
      end_time: minutesToTime(rangeEndMin),
      duration_min: rangeEndMin - cursor,
    });
  }

  return freeSlots;
};

export const findOverlappingBlock = (
  existingBlocks: TimetableBlock[],
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  excludeBlockId?: string,
): TimetableBlock | null => {
  const newStart = timeToMinutes(startTime);
  const newEnd = timeToMinutes(endTime);

  return (
    existingBlocks.find(
      (b) =>
        b.day_of_week === dayOfWeek &&
        b.id !== excludeBlockId &&
        timeToMinutes(b.start_time) < newEnd &&
        timeToMinutes(b.end_time) > newStart,
    ) ?? null
  );
};

export const getBlockStyle = (
  block: TimetableBlock,
  startHour: number,
  endHour: number,
  getMinuteY: (m: number) => number,
): { top: number; height: number; visible: boolean } => {
  const rangeStart = startHour * 60;
  const rangeEnd = endHour * 60;
  const blockStart = timeToMinutes(block.start_time);
  const blockEnd = timeToMinutes(block.end_time);

  if (blockEnd <= rangeStart || blockStart >= rangeEnd) {
    return { top: 0, height: 0, visible: false };
  }

  const clampedStart = Math.max(blockStart, rangeStart);
  const clampedEnd = Math.min(blockEnd, rangeEnd);

  const top = getMinuteY(clampedStart);
  const height = Math.max(getMinuteY(clampedEnd) - top, 20);

  return { top, height, visible: true };
};

export const layoutBlocks = (
  blocks: TimetableBlock[],
): Array<{ block: TimetableBlock; col: number; cols: number }> => {
  if (blocks.length === 0) return [];

  const sorted = [...blocks].sort(
    (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time),
  );

  const result: Array<{ block: TimetableBlock; col: number; cols: number }> = [];
  const columns: TimetableBlock[][] = [];

  for (const block of sorted) {
    const start = timeToMinutes(block.start_time);
    let placed = false;

    for (const c of columns) {
      const lastInCol = c[c.length - 1];
      if (timeToMinutes(lastInCol.end_time) <= start) {
        c.push(block);
        result.push({ block, col: columns.indexOf(c), cols: 0 });
        placed = true;
        break;
      }
    }
    if (!placed) {
      columns.push([block]);
      result.push({ block, col: columns.length - 1, cols: 0 });
    }
  }

  for (const item of result) {
    const s = timeToMinutes(item.block.start_time);
    const e = timeToMinutes(item.block.end_time);
    let maxCol = item.col;
    for (const other of result) {
      const os = timeToMinutes(other.block.start_time);
      const oe = timeToMinutes(other.block.end_time);
      if (os < e && oe > s) {
        maxCol = Math.max(maxCol, other.col);
      }
    }
    item.cols = maxCol + 1;
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const item of result) {
      const s = timeToMinutes(item.block.start_time);
      const e = timeToMinutes(item.block.end_time);
      for (const other of result) {
        const os = timeToMinutes(other.block.start_time);
        const oe = timeToMinutes(other.block.end_time);
        if (os < e && oe > s && other.cols !== item.cols) {
          const newCols = Math.max(item.cols, other.cols);
          item.cols = newCols;
          other.cols = newCols;
          changed = true;
        }
      }
    }
  }

  return result;
};

export const getDayColorClass = (dayIdx: number, todayDow: number): string => {
  if (dayIdx === todayDow) return "text-rose-500";
  if (dayIdx === 0) return "text-red-400";
  if (dayIdx === 6) return "text-blue-500";
  return "text-gray-500";
};
