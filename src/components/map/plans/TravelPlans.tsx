import { useState, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { useSwipe } from "../../../hooks";
import { useTrips } from "../../../hooks";
import {
  Plus,
  Calendar,
  ChevronRight,
  Trash2,
  Edit2,
  MapPin,
  Loader2,
  Plane,
  Tent,
  Map,
  Heart,
  Palmtree,
  Building,
  Share2,
  MoreVertical,
} from "lucide-react";
import { Trip } from "../../../types";
import TripModal from "./TripModal";
import TripDetail from "./TripDetail";
import { motion, AnimatePresence } from "framer-motion";
import { containerVariants, itemVariants } from "../../../constants/animations";
import { parseTripTitle, TRIP_ICONS } from "../../../utils/tripHelpers";
import { useConfirm } from "../../../context/ConfirmContext";
import { generateAndShareBoardingPass } from "../../../utils/boardingPassGenerator";
import { useToast } from "../../../context/ToastContext";
import { useActionSheet } from "../../../context/ActionSheetContext";

const ICON_COMPONENTS: Record<string, any> = {
  plane: Plane,
  tent: Tent,
  map: Map,
  heart: Heart,
  palmtree: Palmtree,
  building: Building,
};

export default function TravelPlans() {
  const { trips, isTripsLoading, deleteTrip } = useTrips();
  const { confirm } = useConfirm();
  const { showActionSheet } = useActionSheet();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isTripModalOpen, setIsTripModalOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const { showToast } = useToast();
  const [activeFilter, setActiveFilter] = useState<
    "all" | "upcoming" | "ongoing" | "past"
  >("all");

  const filterOrder: Array<"all" | "upcoming" | "ongoing" | "past"> = [
    "all",
    "upcoming",
    "ongoing",
    "past",
  ];

  const handleSwipeLeft = useCallback(() => {
    const currentIndex = filterOrder.indexOf(activeFilter);
    if (currentIndex !== -1 && currentIndex < filterOrder.length - 1) {
      setActiveFilter(filterOrder[currentIndex + 1]);
    }
  }, [activeFilter]);

  const handleSwipeRight = useCallback(() => {
    const currentIndex = filterOrder.indexOf(activeFilter);
    if (currentIndex > 0) {
      setActiveFilter(filterOrder[currentIndex - 1]);
    }
  }, [activeFilter]);

  const swipeHandlers = useSwipe(handleSwipeLeft, handleSwipeRight);

  const selectedTripId = searchParams.get("tripId");
  const selectedTrip = useMemo(() => {
    return trips?.find((t) => t.id === selectedTripId) || null;
  }, [trips, selectedTripId]);

  const handleAddTrip = () => {
    setEditingTrip(null);
    setIsTripModalOpen(true);
  };

  const handleEditTrip = (trip: Trip) => {
    setEditingTrip(trip);
    setIsTripModalOpen(true);
  };

  const handleDeleteTrip = async (id: string) => {
    const isConfirmed = await confirm({
      title: "여행 계획 삭제",
      message:
        "이 여행 계획을 삭제할까요?\n여행 계획 내의 스케줄도 함께 삭제됩니다.",
      confirmText: "삭제",
      isDanger: true,
    });
    if (isConfirmed) {
      await deleteTrip.mutateAsync(id);
    }
  };

  const handleSelectTrip = (trip: Trip) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set("tripId", trip.id);
    setSearchParams(newParams);
  };

  const handleShareBoardingPass = async (trip: Trip) => {
    if (isSharing) return;
    setIsSharing(true);

    await generateAndShareBoardingPass(trip, showToast);

    setIsSharing(false);
  };

  const handleOpenTripMenu = (e: React.MouseEvent, trip: Trip) => {
    e.stopPropagation();
    const { rawTitle } = parseTripTitle(trip.title);

    showActionSheet({
      target: e,
      title: rawTitle || "여행 계획",
      actions: [
        {
          label: "보딩패스 공유",
          icon: Share2,
          variant: "primary",
          disabled: isSharing,
          onClick: () => handleShareBoardingPass(trip),
        },
        {
          label: "정보 수정",
          icon: Edit2,
          variant: "info",
          onClick: () => handleEditTrip(trip),
        },
        {
          label: "삭제",
          icon: Trash2,
          isDanger: true,
          onClick: () => handleDeleteTrip(trip.id),
        },
      ],
    });
  };

  const handleBack = () => {
    const newParams = new URLSearchParams(searchParams);
    newParams.delete("tripId");
    setSearchParams(newParams);
  };

  // D-Day 및 여행 상태 계산
  const getTripStatus = (startDateStr: string, endDateStr: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const start = new Date(startDateStr);
    start.setHours(0, 0, 0, 0);

    const end = new Date(endDateStr);
    end.setHours(23, 59, 59, 999);

    if (today >= start && today <= end) {
      return {
        type: "ongoing",
        label: "진행 중",
        colorClass: "bg-emerald-50 text-emerald-600 border border-emerald-100",
      };
    } else if (today < start) {
      const diffTime = start.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return {
        type: "upcoming",
        label: `D-${diffDays}`,
        colorClass: "bg-rose-50 text-rose-600 border border-rose-100",
      };
    } else {
      return {
        type: "past",
        label: "지난 여행",
        colorClass: "bg-gray-50 text-gray-500 border border-gray-150",
      };
    }
  };

  // 여행 기간 계산 (N박 M일)
  const getDurationText = (startDateStr: string, endDateStr: string) => {
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    if (days === 1) return "당일치기";
    return `${days - 1}박 ${days}일`;
  };

  // 필터별 개수 계산
  const counts = useMemo(() => {
    const res = { all: 0, upcoming: 0, ongoing: 0, past: 0 };
    if (!trips) return res;
    res.all = trips.length;
    trips.forEach((t) => {
      const status = getTripStatus(t.start_date, t.end_date).type;
      if (status === "ongoing") res.ongoing++;
      else if (status === "upcoming") res.upcoming++;
      else if (status === "past") res.past++;
    });
    return res;
  }, [trips]);

  // 필터링된 여행 목록
  const filteredTrips = useMemo(() => {
    if (!trips) return [];
    if (activeFilter === "all") return trips;
    return trips.filter((t) => {
      const status = getTripStatus(t.start_date, t.end_date).type;
      return status === activeFilter;
    });
  }, [trips, activeFilter]);

  if (selectedTrip) {
    return <TripDetail trip={selectedTrip} onBack={handleBack} />;
  }

  if (isTripsLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="animate-spin text-rose-400" size={32} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Filter Tabs Row */}
      {trips && trips.length > 0 && (
        <motion.div
          variants={itemVariants}
          initial="hidden"
          animate="visible"
          className="flex shrink-0 items-center justify-between gap-3 px-4 py-4 pt-2"
        >
          <div className="no-scrollbar flex gap-2 overflow-x-auto scroll-smooth">
            {[
              {
                id: "all",
                label: "전체",
                count: counts.all,
                activeClass: "bg-rose-500 text-white shadow-rose-100",
              },
              {
                id: "upcoming",
                label: "예정",
                count: counts.upcoming,
                activeClass: "bg-rose-500 text-white shadow-rose-100",
              },
              {
                id: "ongoing",
                label: "진행 중",
                count: counts.ongoing,
                activeClass: "bg-emerald-500 text-white shadow-emerald-100",
              },
              {
                id: "past",
                label: "지난 여행",
                count: counts.past,
                activeClass: "bg-gray-500 text-white shadow-gray-100",
              },
            ].map((tab) => {
              const isActive = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveFilter(tab.id as any)}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-black whitespace-nowrap shadow-sm transition-all active:scale-95 ${
                    isActive
                      ? tab.activeClass
                      : "bg-gray-50 text-gray-400 shadow-transparent"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-black/5 text-current opacity-60"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            onClick={handleAddTrip}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-sm transition-all hover:bg-rose-600 active:scale-95"
            title="새 계획"
          >
            <Plus size={16} strokeWidth={3} />
          </button>
        </motion.div>
      )}

      <div
        {...swipeHandlers}
        className="custom-scrollbar flex-1 overflow-y-auto p-4 pt-2 pb-32"
      >
        <AnimatePresence mode="wait">
          {!trips || trips.length === 0 ? (
            <motion.div
              key="empty-all"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="mt-4 flex flex-col items-center justify-center rounded-[32px] border border-dashed border-gray-200 bg-gray-50/30 p-8 py-20 text-center"
            >
              <div className="animate-float mb-4 flex h-20 w-20 items-center justify-center rounded-[28px] bg-rose-50 text-rose-400">
                <Calendar size={36} strokeWidth={1.5} />
              </div>
              <h3 className="mb-1 text-base font-black text-gray-800">
                아직 등록된 여행이 없어요
              </h3>
              <p className="mb-6 max-w-[200px] text-xs leading-relaxed text-gray-400">
                새롭고 설레는 우리 둘만의 여행 계획을 세워보세요!
              </p>
              <button
                onClick={handleAddTrip}
                className="flex cursor-pointer items-center gap-1.5 rounded-2xl bg-rose-500 px-5 py-3 text-xs font-black text-white shadow-lg shadow-rose-100 transition-all hover:bg-rose-600 active:scale-95"
              >
                <Plus size={14} strokeWidth={3} />첫 계획 세우기
              </button>
            </motion.div>
          ) : filteredTrips.length === 0 ? (
            <motion.div
              key={`empty-${activeFilter}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center justify-center rounded-[32px] border border-dashed border-gray-200 bg-gray-50/10 p-8 py-20 text-center"
            >
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[24px] bg-gray-50 text-gray-400">
                <Calendar size={28} strokeWidth={1.5} />
              </div>
              <h3 className="mb-1 text-sm font-black text-gray-800">
                {activeFilter === "upcoming"
                  ? "예정된 여행 계획이 없어요"
                  : activeFilter === "ongoing"
                    ? "현재 진행 중인 여행이 없어요"
                    : "지난 여행 계획이 없어요"}
              </h3>
              <p className="text-[11px] text-gray-400">
                필터를 변경하거나 새로운 계획을 추가해 보세요!
              </p>
            </motion.div>
          ) : (
            <motion.div
              key={activeFilter}
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="space-y-4"
            >
              {filteredTrips.map((trip) => {
                const { rawTitle, iconIndex } = parseTripTitle(trip.title);
                const status = getTripStatus(trip.start_date, trip.end_date);
                const duration = getDurationText(
                  trip.start_date,
                  trip.end_date,
                );
                const IconComponent =
                  ICON_COMPONENTS[TRIP_ICONS[iconIndex]?.id] || MapPin;

                const cardClasses =
                  status.type === "ongoing"
                    ? "relative overflow-hidden bg-gradient-to-br from-emerald-50/20 via-white to-white p-5 rounded-[20px] border border-emerald-100/50 flex flex-col gap-4 cursor-pointer shadow-[0_2px_8px_rgba(16,185,129,0.03)] hover:shadow-[0_4px_12px_rgba(16,185,129,0.06)] transition-[background-color,border-color,box-shadow] duration-200"
                    : status.type === "past"
                      ? "relative overflow-hidden bg-gray-50/40 p-4 rounded-[20px] border border-gray-200/50 flex flex-col gap-4 cursor-pointer shadow-none hover:bg-gray-50/80 transition-[background-color,border-color,box-shadow] duration-200"
                      : "relative overflow-hidden bg-white p-5 rounded-[20px] border border-gray-100 flex flex-col gap-4 cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.02)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)] transition-[background-color,border-color,box-shadow] duration-200";

                const iconBgClass =
                  status.type === "ongoing"
                    ? "bg-emerald-50 text-emerald-500"
                    : status.type === "past"
                      ? "bg-gray-100 text-gray-400"
                      : "bg-rose-50 text-rose-500";

                const titleColorClass =
                  status.type === "past"
                    ? "font-bold text-gray-500 text-sm truncate"
                    : "font-black text-gray-800 text-sm truncate";

                return (
                  <motion.div
                    key={trip.id}
                    variants={itemVariants}
                    initial="hidden"
                    animate="visible"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handleSelectTrip(trip)}
                    className={cardClasses}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        {/* Minimalist Icon Badge */}
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBgClass}`}
                        >
                          <IconComponent size={20} strokeWidth={2} />
                        </div>

                        <div className="min-w-0">
                          {/* Status + Duration Badges */}
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9px] font-black tracking-wider uppercase ${status.colorClass}`}
                            >
                              {status.label}
                            </span>
                            <span className="rounded-full border border-gray-100 bg-gray-50 px-2 py-0.5 text-[9px] font-black text-gray-400">
                              {duration}
                            </span>
                          </div>

                          <h3 className={titleColorClass}>{rawTitle}</h3>
                        </div>
                      </div>

                      {/* Actions in card */}
                      <div className="relative z-10 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleOpenTripMenu(e, trip)}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 transition-all hover:bg-gray-100 hover:text-gray-600 active:scale-95"
                          title="더보기"
                        >
                          <MoreVertical size={18} />
                        </button>
                      </div>
                    </div>

                    {/* Dates and Detail Button */}
                    <div className="mt-1 flex items-center justify-between border-t border-gray-50 pt-3.5">
                      <div className="flex items-center gap-1.5 text-gray-400">
                        <Calendar size={12} className="text-gray-300" />
                        <span className="text-[10px] font-bold">
                          {trip.start_date.replace(/-/g, ".")} ~{" "}
                          {trip.end_date.replace(/-/g, ".")}
                        </span>
                      </div>

                      {status.type === "ongoing" ? (
                        <div className="flex items-center rounded-lg bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-600">
                          일정 보기{" "}
                          <ChevronRight
                            size={10}
                            strokeWidth={3}
                            className="ml-0.5"
                          />
                        </div>
                      ) : status.type === "past" ? (
                        <div className="flex items-center rounded-lg bg-gray-100 px-2.5 py-1 text-[10px] font-bold text-gray-400">
                          기록 보기{" "}
                          <ChevronRight
                            size={10}
                            strokeWidth={3}
                            className="ml-0.5"
                          />
                        </div>
                      ) : (
                        <div className="flex items-center rounded-lg bg-rose-50/50 px-2.5 py-1 text-[10px] font-black text-rose-500">
                          일정 보기{" "}
                          <ChevronRight
                            size={10}
                            strokeWidth={3}
                            className="ml-0.5"
                          />
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <TripModal
        trip={editingTrip}
        onClose={() => setIsTripModalOpen(false)}
        isOpen={isTripModalOpen}
      />
    </div>
  );
}
