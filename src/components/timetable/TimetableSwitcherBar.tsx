import React from "react";
import {
  Star,
  Plus,
  MoreHorizontal,
  Edit3,
  Copy,
  Trash2,
} from "lucide-react";
import type { Timetable } from "../../hooks";
import type { TimetableViewMode } from "../../utils/timetableUtils";
import { useActionSheet } from "../../context/ActionSheetContext";
import type { ActionSheetItem } from "../../context/ActionSheetContext";

interface TimetableSwitcherBarProps {
  viewMode: TimetableViewMode;
  timetables: Array<Timetable>;
  selectedTimetable: Timetable | null;
  myTimetables?: Array<Timetable>;
  partnerTimetables?: Array<Timetable>;
  currentMyTimetable?: Timetable | null;
  currentPartnerTimetable?: Timetable | null;
  maxCount: number;
  partnerName: string;
  onSelect: (id: string) => void;
  onSelectMy?: (id: string) => void;
  onSelectPartner?: (id: string) => void;
  onCreateNew: () => void;
  onSetActive: (id: string) => Promise<void>;
  onRename: (timetable: Timetable) => void;
  onDuplicate: (timetable: Timetable) => void;
  onDelete: (timetable: Timetable) => void;
}

const TimetableSwitcherBar: React.FC<TimetableSwitcherBarProps> = ({
  viewMode,
  timetables,
  selectedTimetable,
  myTimetables = [],
  partnerTimetables = [],
  currentMyTimetable = null,
  currentPartnerTimetable = null,
  maxCount,
  partnerName,
  onSelect,
  onSelectMy,
  onSelectPartner,
  onCreateNew,
  onSetActive,
  onRename,
  onDuplicate,
  onDelete,
}) => {
  const { showActionSheet } = useActionSheet();
  const isAtLimit = timetables.length >= maxCount;

  const openPickTimetableMenu = (
    title: string,
    list: Array<Timetable>,
    current: Timetable | null,
    onPick: ((id: string) => void) | undefined,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    if (!onPick || list.length <= 1) return;
    showActionSheet({
      title,
      actions: list.map((tt) => ({
        label: tt.is_active ? `${tt.name} (대표)` : tt.name,
        variant: current?.id === tt.id ? ("primary" as const) : ("default" as const),
        onClick: () => onPick(tt.id),
      })),
      target: event,
    });
  };

  if (viewMode === "together") {
    return (
      <div className="mb-2 flex items-center justify-between gap-2 px-0.5 sm:mb-3">
        <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto py-0.5">
          <button
            type="button"
            onClick={(e) =>
              openPickTimetableMenu(
                "비교할 내 시간표",
                myTimetables,
                currentMyTimetable,
                onSelectMy,
                e,
              )
            }
            className={`flex shrink-0 items-center gap-1.5 rounded-full border border-rose-100 bg-white px-2.5 py-1 text-[11px] font-extrabold text-gray-700 shadow-2xs ${
              myTimetables.length > 1 ? "hover:bg-rose-50/50 cursor-pointer" : "cursor-default"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            <span className="max-w-[110px] truncate">
              나: {currentMyTimetable?.name || "없음"}
            </span>
          </button>
          <button
            type="button"
            onClick={(e) =>
              openPickTimetableMenu(
                `비교할 ${partnerName}님 시간표`,
                partnerTimetables,
                currentPartnerTimetable,
                onSelectPartner,
                e,
              )
            }
            className={`flex shrink-0 items-center gap-1.5 rounded-full border border-sky-100 bg-white px-2.5 py-1 text-[11px] font-extrabold text-gray-700 shadow-2xs ${
              partnerTimetables.length > 1 ? "hover:bg-sky-50/50 cursor-pointer" : "cursor-default"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            <span className="max-w-[120px] truncate">
              {partnerName}: {currentPartnerTimetable?.name || "없음"}
            </span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-600 border border-emerald-100">
          <span className="h-2 w-2 rounded-xs bg-emerald-400/80" />
          <span>공통 공강</span>
        </div>
      </div>
    );
  }

  const openManageMenu = (
    timetable: Timetable,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    const actions: Array<ActionSheetItem> = [
      ...(timetable.is_active
        ? []
        : [
            {
              label: "대표 시간표로 설정",
              icon: Star,
              variant: "warning" as const,
              onClick: () => onSetActive(timetable.id),
            },
          ]),
      {
        label: "이름 변경",
        icon: Edit3,
        variant: "default",
        onClick: () => onRename(timetable),
      },
      {
        label: isAtLimit
          ? `시간표 복제 (최대 ${maxCount}개)`
          : "이 시간표 복제하기",
        icon: Copy,
        variant: "info",
        disabled: isAtLimit,
        onClick: () => onDuplicate(timetable),
      },
      {
        label: "시간표 삭제",
        icon: Trash2,
        variant: "danger",
        isDanger: true,
        onClick: () => onDelete(timetable),
      },
    ];

    showActionSheet({
      title: timetable.name,
      subtitle: timetable.is_active
        ? "홈 화면에 표시되는 대표 시간표"
        : "시간표 관리",
      actions,
      target: event,
    });
  };

  return (
    <div className="mb-2 flex items-center gap-1.5 px-0.5 sm:mb-3">
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
        {timetables.length === 0 ? (
          <span className="px-2 py-1 text-[11px] font-bold text-gray-400">
            {viewMode === "my"
              ? "새 시간표를 만들거나 일정을 바로 추가해보세요"
              : `${partnerName}님의 등록된 시간표가 없어요`}
          </span>
        ) : (
          timetables.map((tt) => {
            const isSelected = selectedTimetable?.id === tt.id;
            return (
              <button
                key={tt.id}
                type="button"
                onClick={(e) => {
                  if (viewMode === "my" && isSelected) {
                    openManageMenu(tt, e);
                  } else {
                    onSelect(tt.id);
                  }
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold transition-all active:scale-95 ${
                  isSelected
                    ? "bg-rose-500 text-white shadow-xs"
                    : "border border-gray-100 bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-700"
                }`}
                title={
                  viewMode === "my" && isSelected
                    ? "클릭하여 시간표 관리"
                    : tt.name
                }
              >
                {tt.is_active && (
                  <Star
                    size={11}
                    className={
                      isSelected
                        ? "fill-white text-white"
                        : "fill-amber-400 text-amber-400"
                    }
                  />
                )}
                <span className="max-w-[140px] truncate">{tt.name}</span>
              </button>
            );
          })
        )}
      </div>

      {viewMode === "my" && (
        <div className="flex shrink-0 items-center gap-1">
          {selectedTimetable && (
            <button
              type="button"
              onClick={(e) => openManageMenu(selectedTimetable, e)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-100 bg-white text-gray-400 shadow-2xs transition-all hover:border-rose-100 hover:bg-rose-50/60 hover:text-rose-500 active:scale-95"
              title="선택한 시간표 관리"
            >
              <MoreHorizontal size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={onCreateNew}
            className={`flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-black shadow-2xs transition-all active:scale-95 ${
              isAtLimit
                ? "border-gray-100 bg-gray-50 text-gray-400"
                : "border-rose-100 bg-white text-rose-500 hover:bg-rose-50"
            }`}
            title={
              isAtLimit
                ? `최대 ${maxCount}개까지 만들 수 있습니다`
                : "새 시간표 추가"
            }
          >
            <Plus size={13} strokeWidth={2.8} />
            <span>
              {timetables.length}/{maxCount}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

export default TimetableSwitcherBar;
