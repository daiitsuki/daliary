import { Plus, Settings2, User, Users, Download } from "lucide-react";
import { Profile } from "../../types";
import type { TimetableViewMode } from "../../utils/timetableUtils";

interface TimetableHeaderProps {
  viewMode: TimetableViewMode;
  onViewModeChange: (mode: TimetableViewMode) => void;
  onAddBlock: () => void;
  onOpenSettings: () => void;
  partnerProfile: Profile | null;
  onExport: () => void;
}

const TimetableHeader = ({
  viewMode,
  onViewModeChange,
  onAddBlock,
  onOpenSettings,
  partnerProfile,
  onExport,
}: TimetableHeaderProps) => {
  return (
    <div className="w-full px-0.5 mb-2 sm:mb-3">
      <div className="relative flex items-center bg-white border border-gray-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-full h-14 sm:h-16 overflow-hidden">
        <div className="flex items-center justify-between w-full px-2 sm:px-3 gap-1">
          {/* 좌측: 설정 및 이미지 저장 */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <button
              onClick={onOpenSettings}
              className="w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center text-gray-400 hover:text-rose-500 hover:bg-rose-50/50 rounded-full transition-all active:scale-90"
              title="표시 시간 설정"
            >
              <Settings2
                className="w-4.5 h-4.5 sm:w-5 sm:h-5"
                strokeWidth={2.2}
              />
            </button>
            <button
              onClick={onExport}
              className="w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center text-gray-400 hover:text-rose-500 hover:bg-rose-50/50 rounded-full transition-all active:scale-90"
              title="이미지로 저장"
            >
              <Download
                className="w-4.5 h-4.5 sm:w-5 sm:h-5"
                strokeWidth={2.2}
              />
            </button>
          </div>

          {/* 중앙: 내 시간표 / 상대방 / 공강 겹쳐보기 전환 */}
          <div className="flex items-center gap-0.5 sm:gap-1 bg-gray-50 rounded-full p-1 min-w-0">
            <button
              onClick={() => onViewModeChange("my")}
              className={`flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-black transition-all duration-300 shrink-0 ${
                viewMode === "my"
                  ? "bg-white text-rose-500 shadow-sm"
                  : "text-gray-400 hover:text-gray-600"
              }`}
            >
              <User size={12} strokeWidth={2.5} />
              <span>나</span>
            </button>
            <button
              onClick={() => onViewModeChange("partner")}
              className={`flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-black transition-all duration-300 min-w-0 ${
                viewMode === "partner"
                  ? "bg-white text-rose-500 shadow-sm"
                  : "text-gray-400 hover:text-gray-600"
              }`}
            >
              <User size={12} strokeWidth={2.5} className="shrink-0" />
              <span className="max-w-[54px] sm:max-w-[80px] truncate">
                {partnerProfile?.nickname || "상대방"}
              </span>
            </button>
            <button
              onClick={() => onViewModeChange("together")}
              className={`flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-black transition-all duration-300 shrink-0 ${
                viewMode === "together"
                  ? "bg-white text-rose-500 shadow-sm"
                  : "text-gray-400 hover:text-gray-600"
              }`}
            >
              <Users size={12} strokeWidth={2.5} />
              <span>공강</span>
            </button>
          </div>

          {/* 우측: 추가 버튼 (내 시간표일 때만 활성) */}
          <button
            onClick={viewMode === "my" ? onAddBlock : undefined}
            className={`w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center rounded-full transition-all active:scale-90 shrink-0 ${
              viewMode === "my"
                ? "text-gray-400 hover:text-rose-500 hover:bg-rose-50/50"
                : "text-gray-200 cursor-not-allowed"
            }`}
            title={
              viewMode === "my"
                ? "새 시간표 추가"
                : viewMode === "together"
                  ? "공강 보기에서는 일정을 추가할 수 없습니다"
                  : `${partnerProfile?.nickname || "상대방"}님의 시간표는 수정할 수 없습니다`
            }
          >
            <Plus className="w-4.5 h-4.5 sm:w-5 sm:h-5" strokeWidth={2.5} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default TimetableHeader;
