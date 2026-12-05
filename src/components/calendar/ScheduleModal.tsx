import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  User,
  Users,
  Trash2,
  Share2,
  CalendarPlusIcon,
  Edit,
  Repeat,
  Minus,
  Plus,
  AlertCircle,
} from "lucide-react";
import DatePicker from "../common/DatePicker";
import { CATEGORY_CONFIG, CategoryType } from "./constants";
import {
  Schedule,
  ScheduleInput,
  RecurrenceType,
  RecurrenceScope,
} from "../../hooks";
import { Profile } from "../../types";
import { shareContent, ShareTemplates } from "../../utils/shareUtils";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import BaseModal from "../common/BaseModal";
import Button from "../common/Button";
import {
  addDaysYmd,
  diffDaysYmd,
  formatRecurrenceSummary,
  getWeekdayYmd,
  validateRecurrenceOverlap,
} from "../../utils/recurrenceUtils";

interface ScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDate: string;
  scheduleToEdit: Schedule | null;
  clickedStartDate?: string;
  clickedEndDate?: string;
  occurrenceDate?: string;
  hasExceptions?: boolean;
  onSave: (data: ScheduleInput, scope?: RecurrenceScope) => Promise<void>;
  onDelete: (id: string, scope?: RecurrenceScope) => Promise<void>;
  myProfile: Profile | null;
  partnerProfile: Profile | null;
}

const RECURRENCE_OPTIONS: { value: RecurrenceType | "none"; label: string }[] = [
  { value: "none", label: "안 함" },
  { value: "daily", label: "매일" },
  { value: "weekly", label: "매주" },
  { value: "monthly", label: "매월" },
  { value: "yearly", label: "매년" },
];

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

const UNIT_LABEL: Record<RecurrenceType, string> = {
  daily: "일",
  weekly: "주",
  monthly: "개월",
  yearly: "년",
};

const ScheduleModal = ({
  isOpen,
  onClose,
  initialDate,
  scheduleToEdit,
  clickedStartDate,
  clickedEndDate,
  occurrenceDate,
  hasExceptions = false,
  onSave,
  onDelete,
  myProfile,
  partnerProfile,
}: ScheduleModalProps) => {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [category, setCategory] = useState<CategoryType>("couple");

  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType | null>(null);
  const [recurrenceInterval, setRecurrenceInterval] = useState(1);
  const [recurrenceDaysOfWeek, setRecurrenceDaysOfWeek] = useState<number[]>([]);
  const [hasEndDate, setHasEndDate] = useState(false);
  const [recurrenceEndDate, setRecurrenceEndDate] = useState(initialDate);

  const [pendingScopeAction, setPendingScopeAction] = useState<{
    type: "save" | "delete";
    ruleChanged: boolean;
  } | null>(null);

  const { confirm } = useConfirm();
  const { showToast } = useToast();

  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!pendingScopeAction) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPendingScopeAction(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingScopeAction]);

  useEffect(() => {
    if (isOpen) {
      setPendingScopeAction(null);
      if (scheduleToEdit) {
        const initStart = clickedStartDate || scheduleToEdit.start_date;
        const initEnd = clickedEndDate || scheduleToEdit.end_date;

        setTitle(scheduleToEdit.title);
        setDescription(scheduleToEdit.description || "");
        setStartDate(initStart);
        setEndDate(initEnd);
        setCategory(scheduleToEdit.category as CategoryType);

        const rType = scheduleToEdit.recurrence_type ?? null;
        setRecurrenceType(rType);
        setRecurrenceInterval(Math.max(1, scheduleToEdit.recurrence_interval ?? 1));
        setRecurrenceDaysOfWeek(
          scheduleToEdit.recurrence_days_of_week?.length
            ? [...scheduleToEdit.recurrence_days_of_week].sort((a, b) => a - b)
            : [getWeekdayYmd(initStart)],
        );
        setHasEndDate(Boolean(scheduleToEdit.recurrence_end_date));
        setRecurrenceEndDate(
          scheduleToEdit.recurrence_end_date || addDaysYmd(initStart, 30),
        );
      } else {
        setTitle("");
        setDescription("");
        setStartDate(initialDate);
        setEndDate(initialDate);
        setCategory("couple");
        setRecurrenceType(null);
        setRecurrenceInterval(1);
        setRecurrenceDaysOfWeek([getWeekdayYmd(initialDate)]);
        setHasEndDate(false);
        setRecurrenceEndDate(addDaysYmd(initialDate, 30));
      }
    }
  }, [isOpen, scheduleToEdit, initialDate, clickedStartDate, clickedEndDate]);

  const handleStartDateChange = (date: string) => {
    const prevDow = getWeekdayYmd(startDate);
    setStartDate(date);

    if (date > endDate) {
      setEndDate(date);
    }
    if (hasEndDate && date > recurrenceEndDate) {
      setRecurrenceEndDate(date);
    } else if (!hasEndDate && recurrenceEndDate < date) {
      setRecurrenceEndDate(addDaysYmd(date, 30));
    }

    if (
      !scheduleToEdit &&
      recurrenceType === "weekly" &&
      recurrenceDaysOfWeek.length === 1 &&
      recurrenceDaysOfWeek[0] === prevDow
    ) {
      setRecurrenceDaysOfWeek([getWeekdayYmd(date)]);
    }
  };

  const handleEndDateChange = (date: string) => {
    if (date < startDate) {
      showToast("종료일은 시작일보다 빠를 수 없습니다.", "error");
      setEndDate(startDate);
    } else {
      setEndDate(date);
    }
  };

  const handleRecurrenceEndDateChange = (date: string) => {
    if (date < startDate) {
      showToast("반복 종료일은 시작일보다 빠를 수 없습니다.", "error");
      setRecurrenceEndDate(startDate);
    } else {
      setRecurrenceEndDate(date);
    }
  };

  const handleSelectRecurrenceType = (next: RecurrenceType | "none") => {
    if (next === "none") {
      setRecurrenceType(null);
      return;
    }
    setRecurrenceType(next);
    if (next === "weekly" && recurrenceDaysOfWeek.length === 0) {
      setRecurrenceDaysOfWeek([getWeekdayYmd(startDate)]);
    }
    if (recurrenceEndDate < startDate) {
      setRecurrenceEndDate(addDaysYmd(startDate, 30));
    }
  };

  const toggleWeekday = (dow: number) => {
    setRecurrenceDaysOfWeek((prev) => {
      if (prev.includes(dow)) {
        if (prev.length === 1) {
          showToast("최소 1개의 요일을 선택해야 해요.", "error");
          return prev;
        }
        return prev.filter((d) => d !== dow);
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const recurrencePreview = useMemo(() => {
    if (!recurrenceType) return "";
    return formatRecurrenceSummary({
      start_date: startDate,
      recurrence_type: recurrenceType,
      recurrence_interval: recurrenceInterval,
      recurrence_days_of_week: recurrenceType === "weekly" ? recurrenceDaysOfWeek : null,
      recurrence_end_date: hasEndDate ? recurrenceEndDate : null,
    });
  }, [
    recurrenceType,
    startDate,
    recurrenceInterval,
    recurrenceDaysOfWeek,
    hasEndDate,
    recurrenceEndDate,
  ]);

  const buildPayload = (
    targetStartDate: string,
    targetEndDate: string,
    includeRecurrence: boolean,
  ): ScheduleInput => {
    if (!includeRecurrence || !recurrenceType) {
      return {
        title: title.trim(),
        description,
        start_date: targetStartDate,
        end_date: targetEndDate,
        category,
        color: CATEGORY_CONFIG[category].color,
        recurrence_type: null,
        recurrence_interval: 1,
        recurrence_days_of_week: null,
        recurrence_end_date: null,
      };
    }

    return {
      title: title.trim(),
      description,
      start_date: targetStartDate,
      end_date: targetEndDate,
      category,
      color: CATEGORY_CONFIG[category].color,
      recurrence_type: recurrenceType,
      recurrence_interval: recurrenceInterval,
      recurrence_days_of_week:
        recurrenceType === "weekly" ? recurrenceDaysOfWeek : null,
      recurrence_end_date: hasEndDate ? recurrenceEndDate : null,
    };
  };

  const executeSave = async (scope?: RecurrenceScope) => {
    setIsSaving(true);
    try {
      let finalStart = startDate;
      let finalEnd = endDate;

      if (scheduleToEdit && scope === "all") {
        const baseStart = clickedStartDate || scheduleToEdit.start_date;
        const baseEnd = clickedEndDate || scheduleToEdit.end_date;
        if (startDate === baseStart && endDate === baseEnd) {
          finalStart = scheduleToEdit.start_date;
          finalEnd = scheduleToEdit.end_date;
        } else {
          const delta = diffDaysYmd(startDate, baseStart);
          const duration = diffDaysYmd(endDate, startDate);
          finalStart = addDaysYmd(scheduleToEdit.start_date, delta);
          finalEnd = addDaysYmd(finalStart, duration);
        }
      }

      const includeRecurrence = scope !== "this";
      const data = buildPayload(finalStart, finalEnd, includeRecurrence);

      await onSave(data, scope);
      showToast(
        scheduleToEdit ? "일정이 수정되었어요." : "일정이 등록되었어요.",
        "success",
      );
      onClose();
    } catch (error: any) {
      console.error(error);
      showToast(error.message || "일정 저장 중 오류가 발생했어요.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const executeDelete = async (scope?: RecurrenceScope) => {
    if (!scheduleToEdit) return;
    setIsDeleting(true);
    try {
      await onDelete(scheduleToEdit.id, scope);
      showToast("일정이 삭제되었어요.", "success");
      onClose();
    } catch (error: any) {
      console.error(error);
      showToast(
        error.message || "일정 삭제 중 오류가 발생했어요.",
        "error",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const checkRuleChanged = (): boolean => {
    if (!scheduleToEdit) return false;
    const origType = scheduleToEdit.recurrence_type ?? null;
    if (recurrenceType !== origType) return true;
    if (!recurrenceType) return false;

    const origInterval = scheduleToEdit.recurrence_interval ?? 1;
    if (recurrenceInterval !== origInterval) return true;

    const origEnd = scheduleToEdit.recurrence_end_date ?? null;
    const curEnd = hasEndDate ? recurrenceEndDate : null;
    if (curEnd !== origEnd) return true;

    if (recurrenceType === "weekly") {
      const origDays = scheduleToEdit.recurrence_days_of_week?.length
        ? [...scheduleToEdit.recurrence_days_of_week].sort((a, b) => a - b)
        : [getWeekdayYmd(scheduleToEdit.start_date)];
      const curDays = [...recurrenceDaysOfWeek].sort((a, b) => a - b);
      if (JSON.stringify(origDays) !== JSON.stringify(curDays)) return true;
    }

    return false;
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!title.trim()) {
      showToast("일정 제목을 입력해주세요.", "error");
      return;
    }

    if (startDate > endDate) {
      showToast("날짜 설정이 올바르지 않습니다.", "error");
      return;
    }

    if (recurrenceType && hasEndDate && recurrenceEndDate < startDate) {
      showToast("반복 종료일은 시작일보다 빠를 수 없습니다.", "error");
      return;
    }

    if (recurrenceType) {
      const overlapError = validateRecurrenceOverlap(startDate, endDate, {
        recurrence_type: recurrenceType,
        recurrence_interval: recurrenceInterval,
        recurrence_days_of_week:
          recurrenceType === "weekly" ? recurrenceDaysOfWeek : null,
      });
      if (overlapError) {
        showToast(overlapError, "error");
        return;
      }
    }

    if (scheduleToEdit?.recurrence_type) {
      setPendingScopeAction({
        type: "save",
        ruleChanged: checkRuleChanged(),
      });
      return;
    }

    await executeSave();
  };

  const handleDelete = async () => {
    if (!scheduleToEdit) return;

    if (scheduleToEdit.recurrence_type) {
      setPendingScopeAction({
        type: "delete",
        ruleChanged: false,
      });
      return;
    }

    const isConfirmed = await confirm({
      title: "일정 삭제",
      message: "일정을 삭제할까요?",
      confirmText: "삭제",
      isDanger: true,
    });
    if (isConfirmed) {
      await executeDelete();
    }
  };

  const handleScopeSelect = async (scope: RecurrenceScope) => {
    const action = pendingScopeAction;
    setPendingScopeAction(null);
    if (!action) return;

    if (action.type === "save") {
      await executeSave(scope);
    } else {
      await executeDelete(scope);
    }
  };

  const handleShare = async () => {
    const targetDate = occurrenceDate || startDate;
    const template = ShareTemplates.schedule(targetDate, title);
    const result = await shareContent(
      template.title,
      template.text,
      template.url,
    );
    if (result === "copied") {
      showToast(
        "클립보드에 복사되었어요. 메신저에 붙여넣기 해주세요!",
        "success",
      );
    } else if (result === "failed") {
      showToast("링크 복사에 실패했어요.", "error");
    }
  };

  const headerContent = scheduleToEdit ? (
    <div className="absolute right-[4.5rem] top-[1.375rem]">
      <button
        type="button"
        onClick={handleShare}
        className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded-full transition-colors"
        title="일정 공유하기"
      >
        <Share2 size={20} />
      </button>
    </div>
  ) : null;

  const scopeDialogPortal =
    typeof document !== "undefined" &&
    createPortal(
      <AnimatePresence>
        {pendingScopeAction && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPendingScopeAction(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-sm bg-white rounded-[28px] shadow-[0_10px_40px_rgba(0,0,0,0.12)] overflow-hidden p-6"
            >
              <div className="flex flex-col items-center text-center mb-5">
                <div className="w-12 h-12 rounded-full flex items-center justify-center mb-3 bg-rose-50 text-rose-500">
                  {pendingScopeAction.type === "delete" ? (
                    <AlertCircle size={24} strokeWidth={2.5} />
                  ) : (
                    <Repeat size={22} strokeWidth={2.5} />
                  )}
                </div>
                <h3 className="text-base font-black text-gray-800 mb-1">
                  {pendingScopeAction.type === "delete"
                    ? "반복 일정 삭제"
                    : "반복 일정 수정"}
                </h3>
                <p className="text-xs font-medium text-gray-500 leading-relaxed">
                  {pendingScopeAction.type === "delete"
                    ? "어느 범위까지 일정을 삭제할까요?"
                    : pendingScopeAction.ruleChanged
                      ? "반복 규칙이 변경되어 이 일정만 따로 수정할 수 없어요."
                      : "변경 사항을 어느 범위까지 적용할까요?"}
                </p>
                {pendingScopeAction.type === "save" && hasExceptions && (
                  <p className="text-[11px] font-bold text-rose-500 mt-1.5">
                    '모든 일정' 패턴 변경 시 기존 개별 수정 일정은 독립 일정으로 유지돼요.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                {!pendingScopeAction.ruleChanged && (
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => handleScopeSelect("this")}
                  >
                    이 일정만
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => handleScopeSelect("future")}
                >
                  이 일정 및 향후 일정
                </Button>
                <Button
                  type="button"
                  variant={pendingScopeAction.type === "delete" ? "danger" : "primary"}
                  size="md"
                  onClick={() => handleScopeSelect("all")}
                >
                  모든 일정
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setPendingScopeAction(null)}
                >
                  취소
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
      document.body,
    );

  const modalSubtitle = useMemo(() => {
    if (!scheduleToEdit?.recurrence_type) return undefined;
    const anchorDate = occurrenceDate || clickedStartDate || scheduleToEdit.start_date;
    const [y, m, d] = anchorDate.split("-").map(Number);
    const currentYear = new Date().getFullYear();
    const dateLabel = y !== currentYear ? `${y}년 ${m}월 ${d}일` : `${m}월 ${d}일`;
    return `${dateLabel} · 반복 일정`;
  }, [scheduleToEdit, occurrenceDate, clickedStartDate]);

  const startDayOfMonth = Number(startDate.slice(8, 10));

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={() => {
          if (!isSaving && !isDeleting) {
            onClose();
          }
        }}
        title={scheduleToEdit ? "일정 수정" : "새 일정 추가"}
        subtitle={modalSubtitle}
        icon={scheduleToEdit ? Edit : CalendarPlusIcon}
        headerContent={headerContent}
        footer={
          <div className="flex gap-3">
            {scheduleToEdit && (
              <Button
                type="button"
                variant="danger-ghost"
                icon={<Trash2 size={18} />}
                onClick={handleDelete}
                disabled={isDeleting || isSaving}
                className="flex-1"
              >
                {" "}
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              onClick={() => handleSubmit()}
              disabled={isSaving || isDeleting}
              className={scheduleToEdit ? "flex-[5]" : "flex-1"}
            >
              {scheduleToEdit ? "수정 내용 저장" : "일정 등록하기"}
            </Button>
          </div>
        }
      >
        <form id="schedule-form" onSubmit={handleSubmit} className="space-y-6">
          {scheduleToEdit?.parent_schedule_id && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gray-100/80 border border-gray-200/70 text-gray-600">
              <Repeat size={14} strokeWidth={2.5} className="shrink-0 text-rose-400" />
              <span className="text-xs font-bold">
                반복 일정에서 분리된 개별 일정이에요
              </span>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-[10px] sm:text-xs font-black text-gray-400 uppercase tracking-widest px-1">
              제목
            </label>
            <input
              autoFocus
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="제목을 입력하세요"
              className="w-full px-5 py-4 bg-white rounded-2xl border border-gray-100 focus:border-rose-200 focus:ring-2 focus:ring-rose-200 font-bold text-sm sm:text-base outline-none shadow-sm transition-all"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <DatePicker
              label="시작 날짜"
              value={startDate}
              onChange={handleStartDateChange}
            />
            <DatePicker
              label="종료 날짜"
              value={endDate}
              onChange={handleEndDateChange}
            />
          </div>

          {/* 반복 설정 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <label className="flex items-center gap-1.5 text-[10px] sm:text-xs font-black text-gray-400 uppercase tracking-widest">
                <Repeat size={12} strokeWidth={2.5} />
                <span>반복</span>
              </label>
              {recurrencePreview && (
                <span className="text-[11px] font-bold text-rose-500">
                  {recurrencePreview}
                </span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-1.5 bg-white p-1.5 rounded-2xl border border-gray-100 shadow-sm">
              {RECURRENCE_OPTIONS.map((opt) => {
                const isSelected =
                  (opt.value === "none" && recurrenceType === null) ||
                  opt.value === recurrenceType;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectRecurrenceType(opt.value)}
                    className={`py-2 rounded-xl text-xs font-black transition-all ${
                      isSelected
                        ? "bg-rose-500 text-white shadow-sm"
                        : "text-gray-400 hover:text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <AnimatePresence initial={false}>
              {recurrenceType && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  <div className="p-3.5 bg-white rounded-2xl border border-gray-100 shadow-sm space-y-3">
                    {/* 반복 간격 */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-600">
                        반복 간격
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setRecurrenceInterval((v) => Math.max(1, v - 1))
                          }
                          disabled={recurrenceInterval <= 1}
                          className="w-8 h-8 rounded-xl bg-gray-50 flex items-center justify-center text-gray-500 hover:bg-gray-100 disabled:opacity-35 transition-colors"
                        >
                          <Minus size={14} strokeWidth={2.5} />
                        </button>
                        <span className="min-w-[56px] text-center text-xs font-black text-gray-800">
                          {recurrenceInterval}
                          {UNIT_LABEL[recurrenceType]}마다
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRecurrenceInterval((v) => Math.min(99, v + 1))
                          }
                          disabled={recurrenceInterval >= 99}
                          className="w-8 h-8 rounded-xl bg-gray-50 flex items-center justify-center text-gray-500 hover:bg-gray-100 disabled:opacity-35 transition-colors"
                        >
                          <Plus size={14} strokeWidth={2.5} />
                        </button>
                      </div>
                    </div>

                    {/* 매주 요일 선택 */}
                    {recurrenceType === "weekly" && (
                      <div className="space-y-2">
                        <span className="block text-xs font-bold text-gray-600">
                          반복 요일
                        </span>
                        <div className="grid grid-cols-7 gap-1.5">
                          {WEEKDAYS.map((dayLabel, idx) => {
                            const active = recurrenceDaysOfWeek.includes(idx);
                            return (
                              <button
                                key={dayLabel}
                                type="button"
                                onClick={() => toggleWeekday(idx)}
                                className={`h-9 rounded-xl text-xs font-black transition-all ${
                                  active
                                    ? "bg-rose-400 text-white shadow-sm"
                                    : "bg-gray-50 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                                }`}
                              >
                                {dayLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 반복 종료 */}
                    <div className="space-y-2.5 pt-1 border-t border-gray-50">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-600">
                          반복 종료
                        </span>
                        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setHasEndDate(false)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                              !hasEndDate
                                ? "bg-white text-gray-800 shadow-xs"
                                : "text-gray-400"
                            }`}
                          >
                            계속 반복
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHasEndDate(true);
                              if (recurrenceEndDate < startDate) {
                                setRecurrenceEndDate(addDaysYmd(startDate, 30));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                              hasEndDate
                                ? "bg-white text-rose-500 shadow-xs"
                                : "text-gray-400"
                            }`}
                          >
                            종료일 지정
                          </button>
                        </div>
                      </div>

                      {hasEndDate && (
                        <DatePicker
                          label="반복 종료 날짜"
                          value={recurrenceEndDate}
                          onChange={handleRecurrenceEndDateChange}
                        />
                      )}

                      {recurrenceType === "monthly" && startDayOfMonth >= 29 && (
                        <p className="text-[11px] font-medium text-gray-400 px-0.5">
                          {startDayOfMonth}일이 없는 달은 해당 월의 마지막 날에 반복돼요.
                        </p>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="space-y-3">
            <label className="block text-[10px] sm:text-xs font-black text-gray-400 uppercase tracking-widest px-1">
              누구의 일정인가요?
            </label>
            <div className="grid grid-cols-3 gap-3">
              {(["me", "partner", "couple"] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`flex flex-col items-center gap-2.5 p-4 rounded-2xl border transition-all shadow-sm ${
                    category === cat
                      ? "bg-white border-rose-200 ring-2 ring-rose-200"
                      : "bg-white border-transparent hover:bg-gray-50 opacity-60 hover:opacity-100"
                  }`}
                >
                  <div
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shadow-sm"
                    style={{ backgroundColor: CATEGORY_CONFIG[cat].color }}
                  >
                    {cat === "couple" ? (
                      <Users size={14} className="text-white" />
                    ) : (
                      <User size={14} className="text-white" />
                    )}
                  </div>
                  <span className="text-[11px] sm:text-xs font-black text-gray-700 whitespace-nowrap">
                    {cat === "me"
                      ? myProfile?.nickname || "나"
                      : cat === "partner"
                        ? partnerProfile?.nickname || "상대방"
                        : "우리"}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[10px] sm:text-xs font-black text-gray-400 uppercase tracking-widest px-1">
              상세 내용
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="메모를 남겨보세요"
              className="w-full px-5 py-4 bg-white rounded-2xl border border-gray-100 focus:border-rose-200 focus:ring-2 focus:ring-rose-200 font-bold text-sm sm:text-base h-32 resize-none outline-none shadow-sm transition-all"
            />
          </div>
        </form>
      </BaseModal>

      {scopeDialogPortal}
    </>
  );
};

export default ScheduleModal;
