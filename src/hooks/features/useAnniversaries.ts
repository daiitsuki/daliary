import { useState, useCallback, useMemo } from "react";
import { useCouple, useHomeData } from "../";
import { Schedule } from "../../context/SchedulesContext";
import { formatDateString } from "../../utils/dateUtils";

export const useAnniversaries = () => {
  const { couple, profile: authProfile } = useCouple();
  const { myProfile, partnerProfile } = useHomeData();
  const [showAnniversaries, setShowAnniversaries] = useState<boolean>(() => {
    const stored = localStorage.getItem("showAnniversaries");
    return stored === null ? true : stored === "true";
  });

  const anniversaryDate = couple?.anniversary_date;

  const toggleAnniversaries = (value: boolean) => {
    setShowAnniversaries(value);
    localStorage.setItem("showAnniversaries", String(value));
  };

  const calculateAnniversaries = useCallback((startDateStr: string): Schedule[] => {
    if (!startDateStr) return [];

    const schedules: Schedule[] = [];
    const startDate = new Date(startDateStr);

    // Ensure we are working with KST-like date (no time component)
    const startYear = startDate.getFullYear();
    const startMonth = startDate.getMonth();
    const startDay = startDate.getDate();

    const currentYear = new Date().getFullYear();
    const endYear = currentYear + 2;

    // 1. 100-day intervals (up to approximately the end year)
    for (let days = 100; days <= 10000; days += 100) {
      const targetDate = new Date(startYear, startMonth, startDay + (days - 1));
      if (targetDate.getFullYear() > endYear) break;

      const dateStr = formatDateString(targetDate);

      schedules.push({
        id: `anniversary-100-${days}-${dateStr}`,
        created_at: new Date().toISOString(),
        couple_id: "system-anniversary",
        writer_id: "system",
        title: `${days}일`,
        description: "기념일",
        start_date: dateStr,
        end_date: dateStr,
        color: "#818CF8", // indigo-400
        category: "couple",
      });
    }

    // 2. Yearly anniversaries
    for (let years = 1; years <= 50; years++) {
      const targetDate = new Date(startYear + years, startMonth, startDay);
      if (targetDate.getFullYear() > endYear) break;

      const dateStr = formatDateString(targetDate);

      schedules.push({
        id: `anniversary-year-${years}-${dateStr}`,
        created_at: new Date().toISOString(),
        couple_id: "system-anniversary",
        writer_id: "system",
        title: `${years}주년`,
        description: "기념일",
        start_date: dateStr,
        end_date: dateStr,
        color: "#818CF8", // indigo-400
        category: "couple",
      });
    }

    return schedules;
  }, []);

  const calculateBirthdaySchedules = useCallback(
    (personId: string, birthDateStr: string, title: string): Schedule[] => {
      if (!birthDateStr) return [];
      const [birthYear, birthMonth, birthDay] = birthDateStr
        .split("-")
        .map(Number);
      if (!birthYear || !birthMonth || !birthDay) return [];

      const currentYear = new Date().getFullYear();
      const fromYear = Math.max(birthYear, currentYear - 2);
      const toYear = currentYear + 2;
      const schedules: Schedule[] = [];

      for (let y = fromYear; y <= toYear; y++) {
        let day = birthDay;
        if (birthMonth === 2 && birthDay === 29) {
          const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
          if (!isLeap) day = 28;
        }

        const dateStr = `${y}-${String(birthMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        schedules.push({
          id: `anniversary-birthday-${personId}-${y}-${dateStr}`,
          created_at: new Date().toISOString(),
          couple_id: "system-anniversary",
          writer_id: "system",
          title,
          description: "기념일",
          start_date: dateStr,
          end_date: dateStr,
          color: "#818CF8", // indigo-400
          category: "couple",
        });
      }

      return schedules;
    },
    [],
  );

  const anniversarySchedules = useMemo(() => {
    if (!showAnniversaries) {
      return [];
    }

    const result: Schedule[] = [];
    if (anniversaryDate) {
      result.push(...calculateAnniversaries(anniversaryDate));
    }

    const me = myProfile || authProfile;
    if (me?.birth_date) {
      const myTitle = me.nickname ? `🎂 ${me.nickname} 생일` : "🎂 내 생일";
      result.push(...calculateBirthdaySchedules(me.id, me.birth_date, myTitle));
    }

    if (partnerProfile?.birth_date && partnerProfile.id !== me?.id) {
      const partnerTitle = partnerProfile.nickname
        ? `🎂 ${partnerProfile.nickname} 생일`
        : "🎂 상대방 생일";
      result.push(
        ...calculateBirthdaySchedules(
          partnerProfile.id,
          partnerProfile.birth_date,
          partnerTitle,
        ),
      );
    }

    return result;
  }, [
    showAnniversaries,
    anniversaryDate,
    myProfile,
    authProfile,
    partnerProfile,
    calculateAnniversaries,
    calculateBirthdaySchedules,
  ]);

  return {
    anniversarySchedules,
    showAnniversaries,
    toggleAnniversaries,
  };
};
