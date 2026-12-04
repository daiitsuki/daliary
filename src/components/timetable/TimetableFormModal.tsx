import React, { useState } from "react";
import { CalendarPlus, Copy, Edit3, Loader2, Check } from "lucide-react";
import BaseModal from "../common/BaseModal";
import Button from "../common/Button";
import Input from "../common/Input";
import Toggle from "../common/Toggle";
import Select from "../common/Select";
import type { SelectOption } from "../common/Select";
import type { Timetable } from "../../hooks";

export type TimetableFormMode = "create" | "duplicate" | "rename";

interface TimetableFormModalProps {
  isOpen: boolean;
  mode: TimetableFormMode;
  targetTimetable: Timetable | null;
  myTimetables: Array<Timetable>;
  onClose: () => void;
  onSubmitCreate: (payload: {
    name: string;
    copyFromId: string | null;
    setAsActive: boolean;
  }) => Promise<void>;
  onSubmitRename: (id: string, name: string) => Promise<void>;
}

const buildCopyName = (sourceName: string): string => {
  const suffix = " 복사본";
  const maxBase = 30 - suffix.length;
  const trimmedBase = sourceName.slice(0, maxBase);
  return `${trimmedBase}${suffix}`;
};

interface TimetableFormInnerProps {
  mode: TimetableFormMode;
  targetTimetable: Timetable | null;
  myTimetables: Array<Timetable>;
  onClose: () => void;
  onSubmitCreate: TimetableFormModalProps["onSubmitCreate"];
  onSubmitRename: TimetableFormModalProps["onSubmitRename"];
}

const TimetableFormInner: React.FC<TimetableFormInnerProps> = ({
  mode,
  targetTimetable,
  myTimetables,
  onClose,
  onSubmitCreate,
  onSubmitRename,
}) => {
  const isFirstTimetable = myTimetables.length === 0;

  const [name, setName] = useState(() => {
    if (mode === "rename" && targetTimetable) {
      return targetTimetable.name;
    }
    if (mode === "duplicate" && targetTimetable) {
      return buildCopyName(targetTimetable.name);
    }
    return "";
  });
  const [createType, setCreateType] = useState<"blank" | "copy">(() =>
    mode === "duplicate" ? "copy" : "blank",
  );
  const [sourceId, setSourceId] = useState(
    () => targetTimetable?.id ?? myTimetables[0]?.id ?? "",
  );
  const [setAsActive, setSetAsActive] = useState(() => {
    if (mode === "rename" && targetTimetable) {
      return targetTimetable.is_active;
    }
    if (mode === "duplicate") {
      return false;
    }
    return isFirstTimetable;
  });
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sourceOptions: Array<SelectOption> = myTimetables.map((t) => ({
    value: t.id,
    label: t.is_active ? `${t.name} (대표)` : t.name,
  }));

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    if (isSaving) {
      return;
    }

    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg("시간표 이름을 입력해주세요.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (mode === "rename" && targetTimetable) {
        await onSubmitRename(targetTimetable.id, trimmed);
      } else {
        const copyId =
          mode === "duplicate"
            ? (targetTimetable?.id ?? sourceId) || null
            : createType === "copy"
              ? sourceId || null
              : null;
        await onSubmitCreate({
          name: trimmed,
          copyFromId: copyId,
          setAsActive: isFirstTimetable ? true : setAsActive,
        });
      }
      onClose();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "저장 중 오류가 발생했습니다.";
      setErrorMsg(message);
    } finally {
      setIsSaving(false);
    }
  };

  const submitLabel =
    mode === "rename"
      ? "이름 저장"
      : mode === "duplicate"
        ? "복제하여 만들기"
        : "시간표 만들기";

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      className="space-y-5"
    >
      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-500">
          {errorMsg}
        </div>
      )}

      <Input
        label="시간표 이름"
        autoFocus
        maxLength={30}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="예: 2026-2학기, 방학 시간표"
        required
      />

      {mode === "create" && myTimetables.length > 0 && (
        <div className="space-y-2.5">
          <label className="ml-1 block text-xs font-bold text-gray-600">
            시작 방식
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCreateType("blank")}
              className={`rounded-2xl border px-3 py-2.5 text-xs font-extrabold transition-all ${
                createType === "blank"
                  ? "border-rose-300 bg-rose-50 text-rose-600"
                  : "border-gray-100 bg-gray-50 text-gray-500 hover:bg-gray-100"
              }`}
            >
              빈 시간표
            </button>
            <button
              type="button"
              onClick={() => setCreateType("copy")}
              className={`rounded-2xl border px-3 py-2.5 text-xs font-extrabold transition-all ${
                createType === "copy"
                  ? "border-rose-300 bg-rose-50 text-rose-600"
                  : "border-gray-100 bg-gray-50 text-gray-500 hover:bg-gray-100"
              }`}
            >
              기존 시간표 복제
            </button>
          </div>

          {createType === "copy" && sourceOptions.length > 0 && (
            <div className="pt-1">
              <Select
                options={sourceOptions}
                value={sourceId}
                onChange={setSourceId}
                className="w-full"
              />
            </div>
          )}
        </div>
      )}

      {mode !== "rename" && !isFirstTimetable && (
        <div className="overflow-hidden rounded-2xl border border-gray-100 bg-gray-50/70">
          <Toggle
            checked={setAsActive}
            onChange={() => setSetAsActive((prev) => !prev)}
            label="대표 시간표로 바로 적용"
          />
        </div>
      )}

      <div className="pt-1">
        <Button
          type="submit"
          variant="primary"
          disabled={isSaving || !name.trim()}
          icon={
            isSaving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Check size={16} strokeWidth={3} />
            )
          }
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
};

const TimetableFormModal: React.FC<TimetableFormModalProps> = ({
  isOpen,
  mode,
  targetTimetable,
  myTimetables,
  onClose,
  onSubmitCreate,
  onSubmitRename,
}) => {
  const title =
    mode === "rename"
      ? "시간표 이름 변경"
      : mode === "duplicate"
        ? "시간표 복제하기"
        : "새 시간표 만들기";

  const icon =
    mode === "rename" ? Edit3 : mode === "duplicate" ? Copy : CalendarPlus;

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={
        mode === "duplicate" && targetTimetable
          ? `'${targetTimetable.name}'의 모든 일정을 복사합니다.`
          : undefined
      }
      icon={icon}
      maxWidth="sm"
    >
      {isOpen && (
        <TimetableFormInner
          key={`${mode}-${targetTimetable?.id ?? "new"}`}
          mode={mode}
          targetTimetable={targetTimetable}
          myTimetables={myTimetables}
          onClose={onClose}
          onSubmitCreate={onSubmitCreate}
          onSubmitRename={onSubmitRename}
        />
      )}
    </BaseModal>
  );
};

export default TimetableFormModal;
