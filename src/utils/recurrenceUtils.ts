export type RecurrenceType = "daily" | "weekly" | "monthly" | "yearly";
export type RecurrenceScope = "this" | "future" | "all";

export interface RecurrenceRule {
  recurrence_type?: RecurrenceType | null;
  recurrence_interval?: number;
  recurrence_days_of_week?: Array<number> | null;
  recurrence_end_date?: string | null;
  excluded_dates?: Array<string>;
}

export interface RecurrenceScheduleLike extends RecurrenceRule {
  id: string;
  start_date: string;
  end_date: string;
  parent_schedule_id?: string | null;
  original_date?: string | null;
  masterId?: string;
  occurrenceDate?: string;
  masterStartDate?: string;
  masterEndDate?: string;
  occurrenceCountInMonth?: number;
}

export interface YmdParts {
  y: number;
  m: number;
  d: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function parseYmd(ymd: string): YmdParts {
  const [y, m, d] = ymd.split("-").map(Number);
  return { y, m, d };
}

export function formatYmd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function ymdToUtcMs(ymd: string): number {
  const { y, m, d } = parseYmd(ymd);
  return Date.UTC(y, m - 1, d);
}

export function utcMsToYmd(ms: number): string {
  const dt = new Date(ms);
  return formatYmd(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate(),
  );
}

export function addDaysYmd(ymd: string, days: number): string {
  return utcMsToYmd(ymdToUtcMs(ymd) + days * MS_PER_DAY);
}

export function diffDaysYmd(a: string, b: string): number {
  return Math.round((ymdToUtcMs(a) - ymdToUtcMs(b)) / MS_PER_DAY);
}

export function getWeekdayYmd(ymd: string): number {
  return new Date(ymdToUtcMs(ymd)).getUTCDay();
}

export function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function normalizeWeekdays(
  days: Array<number> | null | undefined,
  fallbackStartDate: string,
): Array<number> {
  if (!days || days.length === 0) {
    return [getWeekdayYmd(fallbackStartDate)];
  }
  return Array.from(new Set(days)).sort((a, b) => a - b);
}

/**
 * Validates that a multi-day schedule's duration does not overlap its own next recurrence.
 * Returns a user-facing error message or null when valid.
 */
export function validateRecurrenceOverlap(
  startDate: string,
  endDate: string,
  rule: Pick<
    RecurrenceRule,
    "recurrence_type" | "recurrence_interval" | "recurrence_days_of_week"
  >,
): string | null {
  if (!rule.recurrence_type) {
    return null;
  }

  const durationDays = Math.max(0, diffDaysYmd(endDate, startDate));
  if (durationDays === 0) {
    return null;
  }

  const interval = Math.max(1, rule.recurrence_interval || 1);

  if (rule.recurrence_type === "daily") {
    if (interval <= durationDays) {
      return "일정 기간이 매일 반복 간격과 겹쳐요. 기간을 줄이거나 반복 간격을 늘려주세요.";
    }
    return null;
  }

  if (rule.recurrence_type === "weekly") {
    const days = normalizeWeekdays(rule.recurrence_days_of_week, startDate);
    let minGap = 7 * interval;

    for (let i = 0; i < days.length - 1; i++) {
      minGap = Math.min(minGap, days[i + 1] - days[i]);
    }
    const [lastDay = days[0]] = days.slice(-1);
    const wrapGap = 7 * interval - (lastDay - days[0]);
    minGap = Math.min(minGap, wrapGap);

    if (minGap <= durationDays) {
      return "일정 기간이 선택한 반복 요일 간격과 겹쳐요.";
    }
    return null;
  }

  if (rule.recurrence_type === "monthly") {
    if (durationDays >= 28 * interval) {
      return "일정 기간이 매월 반복 주기와 겹쳐요.";
    }
    return null;
  }

  if (rule.recurrence_type === "yearly") {
    if (durationDays >= 365 * interval) {
      return "일정 기간이 매년 반복 주기와 겹쳐요.";
    }
  }

  return null;
}

/**
 * Exact TypeScript counterpart to SQL `public.schedule_occurs_on`.
 */
export function scheduleOccursOn(
  schedule: Pick<
    RecurrenceScheduleLike,
    | "start_date"
    | "end_date"
    | "recurrence_type"
    | "recurrence_interval"
    | "recurrence_days_of_week"
    | "recurrence_end_date"
    | "excluded_dates"
  >,
  targetDate: string,
): boolean {
  if (!schedule.recurrence_type) {
    return targetDate >= schedule.start_date && targetDate <= schedule.end_date;
  }

  if (targetDate < schedule.start_date) {
    return false;
  }

  const duration = Math.max(0, diffDaysYmd(schedule.end_date, schedule.start_date));
  const interval = Math.max(1, schedule.recurrence_interval || 1);
  const excludedSet = new Set(schedule.excluded_dates || []);
  const startParts = parseYmd(schedule.start_date);
  const startDow = getWeekdayYmd(schedule.start_date);
  const startWeekSunday = addDaysYmd(schedule.start_date, -startDow);
  const weekDays =
    schedule.recurrence_type === "weekly"
      ? normalizeWeekdays(schedule.recurrence_days_of_week, schedule.start_date)
      : [];

  for (let offset = 0; offset <= duration; offset++) {
    const occStart = addDaysYmd(targetDate, -offset);
    if (occStart < schedule.start_date) {
      continue;
    }
    if (schedule.recurrence_end_date && occStart > schedule.recurrence_end_date) {
      continue;
    }
    if (excludedSet.has(occStart)) {
      continue;
    }

    if (schedule.recurrence_type === "daily") {
      if (diffDaysYmd(occStart, schedule.start_date) % interval === 0) {
        return true;
      }
    } else if (schedule.recurrence_type === "weekly") {
      const occDow = getWeekdayYmd(occStart);
      if (weekDays.includes(occDow)) {
        const occWeekSunday = addDaysYmd(occStart, -occDow);
        const weekDiff = Math.round(
          diffDaysYmd(occWeekSunday, startWeekSunday) / 7,
        );
        if (weekDiff >= 0 && weekDiff % interval === 0) {
          return true;
        }
      }
    } else if (schedule.recurrence_type === "monthly") {
      const occParts = parseYmd(occStart);
      const monthsDiff =
        (occParts.y - startParts.y) * 12 + (occParts.m - startParts.m);
      if (monthsDiff >= 0 && monthsDiff % interval === 0) {
        const expectedDay = Math.min(
          startParts.d,
          daysInMonth(occParts.y, occParts.m),
        );
        if (occParts.d === expectedDay) {
          return true;
        }
      }
    } else if (schedule.recurrence_type === "yearly") {
      const occParts = parseYmd(occStart);
      const yearsDiff = occParts.y - startParts.y;
      if (
        yearsDiff >= 0 &&
        yearsDiff % interval === 0 &&
        occParts.m === startParts.m
      ) {
        const expectedDay = Math.min(
          startParts.d,
          daysInMonth(occParts.y, occParts.m),
        );
        if (occParts.d === expectedDay) {
          return true;
        }
      }
    }
  }

  return false;
}

function collectOccurrenceStarts<T extends RecurrenceScheduleLike>(
  schedule: T,
  rangeStart: string,
  rangeEnd: string,
  limit?: number,
): Array<string> {
  if (!schedule.recurrence_type) {
    return [];
  }

  const duration = Math.max(0, diffDaysYmd(schedule.end_date, schedule.start_date));
  const minOccStart = addDaysYmd(rangeStart, -duration);
  const effStart =
    minOccStart > schedule.start_date ? minOccStart : schedule.start_date;
  const effEnd =
    schedule.recurrence_end_date && schedule.recurrence_end_date < rangeEnd
      ? schedule.recurrence_end_date
      : rangeEnd;

  if (effEnd < effStart) {
    return [];
  }

  const interval = Math.max(1, schedule.recurrence_interval || 1);
  const excludedSet = new Set(schedule.excluded_dates || []);
  const results: Array<string> = [];

  const tryPush = (occStart: string): boolean => {
    if (occStart < effStart || occStart > effEnd) {
      return true;
    }
    if (excludedSet.has(occStart)) {
      return true;
    }
    const occEnd = addDaysYmd(occStart, duration);
    if (occEnd >= rangeStart && occStart <= rangeEnd) {
      results.push(occStart);
      if (limit && results.length >= limit) {
        return false;
      }
    }
    return true;
  };

  if (schedule.recurrence_type === "daily") {
    const offsetDays = Math.max(0, diffDaysYmd(effStart, schedule.start_date));
    const rem = offsetDays % interval;
    const firstOffset = rem === 0 ? offsetDays : offsetDays + (interval - rem);
    let cur = addDaysYmd(schedule.start_date, firstOffset);
    let guard = 0;

    while (cur <= effEnd && guard < 10_000) {
      guard++;
      if (!tryPush(cur)) {
        break;
      }
      cur = addDaysYmd(cur, interval);
    }
  } else if (schedule.recurrence_type === "weekly") {
    const days = normalizeWeekdays(
      schedule.recurrence_days_of_week,
      schedule.start_date,
    );
    const startDow = getWeekdayYmd(schedule.start_date);
    const startWeekSunday = addDaysYmd(schedule.start_date, -startDow);
    const effStartWeekSunday = addDaysYmd(effStart, -getWeekdayYmd(effStart));
    const weekDiff = Math.max(
      0,
      Math.round(diffDaysYmd(effStartWeekSunday, startWeekSunday) / 7),
    );
    const rem = weekDiff % interval;
    const firstWeekDiff = rem === 0 ? weekDiff : weekDiff + (interval - rem);
    let weekSun = addDaysYmd(startWeekSunday, firstWeekDiff * 7);
    let guard = 0;

    while (weekSun <= effEnd && guard < 5000) {
      guard++;
      let shouldStop = false;
      for (const dow of days) {
        const occStart = addDaysYmd(weekSun, dow);
        if (!tryPush(occStart)) {
          shouldStop = true;
          break;
        }
      }
      if (shouldStop) {
        break;
      }
      weekSun = addDaysYmd(weekSun, interval * 7);
    }
  } else if (schedule.recurrence_type === "monthly") {
    const startParts = parseYmd(schedule.start_date);
    const effParts = parseYmd(effStart);
    const monthsDiff = Math.max(
      0,
      (effParts.y - startParts.y) * 12 + (effParts.m - startParts.m),
    );
    const rem = monthsDiff % interval;
    let mIdx = rem === 0 ? monthsDiff : monthsDiff + (interval - rem);
    let guard = 0;

    while (guard < 2400) {
      guard++;
      const totalMonths = startParts.y * 12 + (startParts.m - 1) + mIdx;
      const y = Math.floor(totalMonths / 12);
      const m = (totalMonths % 12) + 1;
      const d = Math.min(startParts.d, daysInMonth(y, m));
      const occStart = formatYmd(y, m, d);
      if (occStart > effEnd) {
        break;
      }
      if (!tryPush(occStart)) {
        break;
      }
      mIdx += interval;
    }
  } else if (schedule.recurrence_type === "yearly") {
    const startParts = parseYmd(schedule.start_date);
    const effParts = parseYmd(effStart);
    const yearsDiff = Math.max(0, effParts.y - startParts.y);
    const rem = yearsDiff % interval;
    let yIdx = rem === 0 ? yearsDiff : yearsDiff + (interval - rem);
    let guard = 0;

    while (guard < 500) {
      guard++;
      const y = startParts.y + yIdx;
      const d = Math.min(startParts.d, daysInMonth(y, startParts.m));
      const occStart = formatYmd(y, startParts.m, d);
      if (occStart > effEnd) {
        break;
      }
      if (!tryPush(occStart)) {
        break;
      }
      yIdx += interval;
    }
  }

  return results;
}

function makeExpandedInstance<T extends RecurrenceScheduleLike>(
  master: T,
  occStart: string,
  extra?: Partial<RecurrenceScheduleLike>,
): T {
  const duration = Math.max(0, diffDaysYmd(master.end_date, master.start_date));
  const occEnd = addDaysYmd(occStart, duration);
  return {
    ...master,
    ...extra,
    id: `${master.id}__${occStart}`,
    start_date: occStart,
    end_date: occEnd,
    masterId: master.id,
    occurrenceDate: occStart,
    masterStartDate: master.start_date,
    masterEndDate: master.end_date,
  };
}

/**
 * Expands recurring schedules into concrete instances overlapping [rangeStart, rangeEnd].
 * Single schedules are included directly if they overlap [rangeStart, rangeEnd].
 */
export function expandSchedulesInRange<T extends RecurrenceScheduleLike>(
  schedules: Array<T>,
  rangeStart: string,
  rangeEnd: string,
): Array<T> {
  const expanded: Array<T> = [];

  for (const schedule of schedules) {
    if (!schedule.recurrence_type) {
      if (schedule.start_date <= rangeEnd && schedule.end_date >= rangeStart) {
        expanded.push(schedule);
      }
      continue;
    }

    const occStarts = collectOccurrenceStarts(schedule, rangeStart, rangeEnd);
    for (const occStart of occStarts) {
      expanded.push(makeExpandedInstance(schedule, occStart));
    }
  }

  return expanded;
}

/**
 * Picks a single representative occurrence for search results or month-level compressed list.
 */
export function findRepresentativeOccurrence<T extends RecurrenceScheduleLike>(
  schedule: T,
  todayStr: string,
  windowStart?: string,
  windowEnd?: string,
): T | null {
  if (!schedule.recurrence_type) {
    if (windowStart && windowEnd) {
      return schedule.start_date <= windowEnd && schedule.end_date >= windowStart
        ? schedule
        : null;
    }
    return schedule;
  }

  if (windowStart && windowEnd) {
    const occStarts = collectOccurrenceStarts(schedule, windowStart, windowEnd);
    const [lastOcc] = occStarts.slice(-1);
    if (!lastOcc) {
      return null;
    }

    const duration = Math.max(0, diffDaysYmd(schedule.end_date, schedule.start_date));
    let chosen = lastOcc;

    const todayMatch = occStarts.find((start) => {
      const end = addDaysYmd(start, duration);
      return start <= todayStr && todayStr <= end;
    });
    if (todayMatch) {
      chosen = todayMatch;
    } else {
      const upcomingMatch = occStarts.find((start) => start > todayStr);
      if (upcomingMatch) {
        chosen = upcomingMatch;
      }
    }

    return makeExpandedInstance(schedule, chosen, {
      occurrenceCountInMonth: occStarts.length,
    });
  }

  // Unbounded search mode: today -> next upcoming -> last past
  const duration = Math.max(0, diffDaysYmd(schedule.end_date, schedule.start_date));
  const todayCandidates = collectOccurrenceStarts(
    schedule,
    todayStr,
    todayStr,
    1,
  );
  if (todayCandidates.length > 0) {
    return makeExpandedInstance(schedule, todayCandidates[0]);
  }

  const futureEnd = schedule.recurrence_end_date ?? "2099-12-31";
  if (futureEnd >= todayStr) {
    const nextSearchStart = addDaysYmd(todayStr, 1);
    const nextCandidates = collectOccurrenceStarts(
      schedule,
      nextSearchStart,
      futureEnd,
      1,
    );
    if (nextCandidates.length > 0) {
      return makeExpandedInstance(schedule, nextCandidates[0]);
    }
  }

  const pastCap =
    schedule.recurrence_end_date && schedule.recurrence_end_date < todayStr
      ? schedule.recurrence_end_date
      : addDaysYmd(todayStr, -1);
  if (pastCap >= schedule.start_date) {
    const lookbackStart = addDaysYmd(pastCap, -Math.max(400, duration + 366));
    const effPastStart =
      lookbackStart > schedule.start_date ? lookbackStart : schedule.start_date;
    const pastCandidates = collectOccurrenceStarts(
      schedule,
      effPastStart,
      pastCap,
    );
    const [lastPast] = pastCandidates.slice(-1);
    if (lastPast) {
      return makeExpandedInstance(schedule, lastPast);
    }
  }

  return makeExpandedInstance(schedule, schedule.start_date);
}

/**
 * Formats a concise Korean recurrence badge label (e.g. "매일", "2주마다", "매주 월·수").
 */
export function formatRecurrenceShortLabel(
  rule: Pick<
    RecurrenceRule,
    "recurrence_type" | "recurrence_interval" | "recurrence_days_of_week"
  >,
): string {
  if (!rule.recurrence_type) {
    return "";
  }
  const interval = Math.max(1, rule.recurrence_interval || 1);

  if (rule.recurrence_type === "daily") {
    return interval === 1 ? "매일" : `${interval}일마다`;
  }

  if (rule.recurrence_type === "weekly") {
    const days = rule.recurrence_days_of_week
      ? Array.from(new Set(rule.recurrence_days_of_week)).sort((a, b) => a - b)
      : [];
    const dayStr = days.map((d) => WEEKDAY_LABELS[d]).join("·");
    const prefix = interval === 1 ? "매주" : `${interval}주마다`;
    return dayStr ? `${prefix} ${dayStr}` : prefix;
  }

  if (rule.recurrence_type === "monthly") {
    return interval === 1 ? "매월" : `${interval}개월마다`;
  }

  return interval === 1 ? "매년" : `${interval}년마다`;
}

/**
 * Formats a full human-readable Korean recurrence summary for modals and search cards.
 */
export function formatRecurrenceSummary(
  rule: Pick<
    RecurrenceRule,
    | "recurrence_type"
    | "recurrence_interval"
    | "recurrence_days_of_week"
    | "recurrence_end_date"
  > & { start_date: string },
): string {
  if (!rule.recurrence_type) {
    return "";
  }

  const interval = Math.max(1, rule.recurrence_interval || 1);
  const { m, d } = parseYmd(rule.start_date);
  let base: string;

  if (rule.recurrence_type === "daily") {
    base = interval === 1 ? "매일" : `${interval}일마다`;
  } else if (rule.recurrence_type === "weekly") {
    const days = normalizeWeekdays(rule.recurrence_days_of_week, rule.start_date);
    const dayStr = days.map((dow) => WEEKDAY_LABELS[dow]).join("·");
    base = interval === 1 ? `매주 ${dayStr}` : `${interval}주마다 ${dayStr}`;
  } else if (rule.recurrence_type === "monthly") {
    base = interval === 1 ? `매월 ${d}일` : `${interval}개월마다 ${d}일`;
  } else {
    base =
      interval === 1
        ? `매년 ${m}월 ${d}일`
        : `${interval}년마다 ${m}월 ${d}일`;
  }

  if (rule.recurrence_end_date) {
    return `${base} (~${rule.recurrence_end_date.split("-").join(".")})`;
  }
  return `${base} 반복`;
}
