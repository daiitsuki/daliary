import { useState, useMemo } from "react";
import { useTripPlans } from "../../../hooks";
import { Trip, TripPlan } from "../../../types";
import {
  ChevronLeft,
  Plus,
  Trash2,
  MapPin,
  Calendar,
  Utensils,
  Car,
  Coffee,
  Bed,
  MoreHorizontal,
  Camera,
  Map as MapIcon,
  Navigation,
  Loader2,
  CheckCircle,
  Share2,
  Archive,
  MoreVertical,
} from "lucide-react";
import PlanItemModal from "./PlanItemModal";
import TripMapModal from "./TripMapModal";
import VisitForm from "../shared/VisitForm";
import { motion, AnimatePresence } from "framer-motion";
import { containerVariants, itemVariants } from "../../../constants/animations";
import { parseTripTitle } from "../../../utils/tripHelpers";
import { shareContent, ShareTemplates } from "../../../utils/shareUtils";
import { useConfirm } from "../../../context/ConfirmContext";
import { useToast } from "../../../context/ToastContext";
import { useActionSheet, ActionSheetItem } from "../../../context/ActionSheetContext";

interface TripDetailProps {
  trip: Trip;
  onBack: () => void;
}

const CATEGORY_ICONS: Record<string, any> = {
  restaurant: Utensils,
  transport: Car,
  cafe: Coffee,
  accommodation: Bed,
  activity: Camera,
  etc: MoreHorizontal,
};

const CATEGORY_LABELS: Record<string, string> = {
  restaurant: "식당",
  transport: "이동",
  cafe: "카페",
  accommodation: "숙소",
  activity: "체험",
  etc: "기타",
};

const CATEGORY_COLORS: Record<string, string> = {
  restaurant: "text-orange-500 bg-orange-50",
  transport: "text-blue-500 bg-blue-50",
  cafe: "text-amber-500 bg-amber-50",
  accommodation: "text-indigo-500 bg-indigo-50",
  activity: "text-rose-500 bg-rose-50",
  etc: "text-gray-500 bg-gray-50",
};

export default function TripDetail({ trip, onBack }: TripDetailProps) {
  const { plans, isPlansLoading, updatePlan, deletePlan } = useTripPlans(
    trip.id,
  );
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const { showActionSheet } = useActionSheet();
  const { rawTitle } = useMemo(() => parseTripTitle(trip.title), [trip.title]);
  const [activeDay, setActiveDay] = useState(1);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<TripPlan | null>(null);
  const [isVisitFormOpen, setIsVisitFormOpen] = useState(false);
  const [selectedPlanForCert, setSelectedPlanForCert] =
    useState<TripPlan | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const poolPlans = useMemo(() => {
    return plans?.filter((p) => p.day_number === 0) || [];
  }, [plans]);

  const daysCount = useMemo(() => {
    const start = new Date(trip.start_date);
    const end = new Date(trip.end_date);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
  }, [trip.start_date, trip.end_date]);

  const plansByDay = useMemo(() => {
    const grouped: Record<number, TripPlan[]> = {};
    for (let i = 1; i <= daysCount; i++) {
      const dayPlans = plans?.filter((p) => p.day_number === i) || [];
      grouped[i] = [...dayPlans].sort((a, b) => {
        const timeA = a.start_time || "99:99";
        const timeB = b.start_time || "99:99";
        if (timeA !== timeB) return timeA.localeCompare(timeB);
        return (a.order_index || 0) - (b.order_index || 0);
      });
    }
    return grouped;
  }, [plans, daysCount]);

  const handleAddPlan = () => {
    setEditingPlan(null);
    setIsPlanModalOpen(true);
  };

  const handleEditPlan = (plan: TripPlan) => {
    if (!isDragging) {
      setEditingPlan(plan);
      setIsPlanModalOpen(true);
    }
  };

  const handleDeletePlan = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const isConfirmed = await confirm({
      title: "스케줄 삭제",
      message: "이 스케줄을 삭제할까요?",
      confirmText: "삭제",
      isDanger: true,
    });
    if (isConfirmed) {
      await deletePlan.mutateAsync(id);
    }
  };

  const handleAssignToDay = async (
    e: React.MouseEvent,
    plan: TripPlan,
    targetDay: number,
  ) => {
    e.stopPropagation();
    try {
      await updatePlan.mutateAsync({
        id: plan.id,
        day_number: targetDay,
        start_time: plan.start_time || "12:00",
        end_time: plan.end_time || "13:00",
      });
      showToast(
        `'${plan.place_name || "장소"}'를 Day ${targetDay}에 추가했어요!`,
        "success",
      );
    } catch {
      showToast("일정 추가에 실패했습니다.", "error");
    }
  };

  const handleOpenVisitForm = (e: React.MouseEvent, plan: TripPlan) => {
    e.stopPropagation();
    setSelectedPlanForCert(plan);
    setIsVisitFormOpen(true);
  };

  const handleOpenScheduleMenu = (e: React.MouseEvent, plan: TripPlan) => {
    e.stopPropagation();
    const isUndecided = !plan.place_name || plan.place_name === "미정";

    const actions: ActionSheetItem[] = [
      ...(!isUndecided
        ? [
            {
              label: "방문 인증하기",
              icon: CheckCircle,
              variant: "primary" as const,
              onClick: () => handleOpenVisitForm(e, plan),
            },
            {
              label: "네이버 지도",
              icon: Navigation,
              variant: "info" as const,
              onClick: () => {
                window.open(
                  `https://map.naver.com/p/search/${encodeURIComponent(plan.place_name || "")}`,
                  "_blank",
                  "noopener,noreferrer",
                );
              },
            },
          ]
        : []),
      {
        label: "삭제",
        icon: Trash2,
        isDanger: true,
        onClick: () => handleDeletePlan(e, plan.id),
      },
    ];

    showActionSheet({
      target: e,
      title: plan.place_name || "스케줄",
      actions,
    });
  };

  const handleOpenPoolMenu = (e: React.MouseEvent, plan: TripPlan) => {
    e.stopPropagation();
    const isUndecided = !plan.place_name || plan.place_name === "미정";

    const actions: ActionSheetItem[] = [
      ...(!isUndecided
        ? [
            {
              label: "네이버 지도",
              icon: Navigation,
              variant: "info" as const,
              onClick: () => {
                window.open(
                  `https://map.naver.com/p/search/${encodeURIComponent(plan.place_name || "")}`,
                  "_blank",
                  "noopener,noreferrer",
                );
              },
            },
          ]
        : []),
      {
        label: "삭제",
        icon: Trash2,
        isDanger: true,
        onClick: () => handleDeletePlan(e, plan.id),
      },
    ];

    showActionSheet({
      target: e,
      title: plan.place_name || "보관함 장소",
      actions,
    });
  };

  const handleDragEnd = (_: any, info: any) => {
    const swipeThreshold = 50;
    if (info.offset.x < -swipeThreshold && activeDay < daysCount) {
      setActiveDay((prev) => prev + 1);
    } else if (info.offset.x > swipeThreshold && activeDay > 0) {
      setActiveDay((prev) => prev - 1);
    }
    setTimeout(() => setIsDragging(false), 50);
  };

  const handleShareTrip = async () => {
    const template = ShareTemplates.trip(rawTitle, trip.id);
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

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-white">
      {/* Header Section */}
      <motion.div
        variants={itemVariants}
        initial="hidden"
        animate="visible"
        className="z-20 shrink-0 bg-white px-4 pt-4 pb-2"
      >
        <div className="mb-4 flex items-center gap-3">
          <button
            onClick={onBack}
            className="-ml-2 rounded-xl p-2 text-gray-400 transition-all hover:bg-gray-50"
          >
            <ChevronLeft size={24} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold text-gray-800">
              {rawTitle}
            </h2>
            <p className="mt-0.5 text-xs font-bold tracking-widest text-rose-500 uppercase">
              {trip.start_date} ~ {trip.end_date}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={handleShareTrip}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-100 bg-gray-50 text-gray-500 transition-all hover:bg-rose-50 hover:text-rose-500 active:scale-95"
              title="여행 계획 공유"
            >
              <Share2 size={16} />
            </button>
            <button
              onClick={() => setIsMapModalOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-100 bg-gray-50 text-rose-500 transition-all hover:bg-rose-50 active:scale-95"
              title="지도 보기"
            >
              <MapIcon size={16} />
            </button>
            <button
              onClick={handleAddPlan}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500 text-white shadow-sm transition-all hover:bg-rose-600 active:scale-95"
              title="계획 추가"
            >
              <Plus size={16} strokeWidth={2.5} />
            </button>
          </div>
        </div>

        {/* Category & Day Selector */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {/* 보관함 카테고리 탭 */}
          <button
            onClick={() => setActiveDay(0)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-black shadow-sm transition-all active:scale-95 ${
              activeDay === 0
                ? "bg-amber-500 text-white shadow-amber-100"
                : "border border-amber-200/50 bg-amber-50 text-amber-700/80 shadow-transparent hover:bg-amber-100/80"
            }`}
          >
            <Archive
              size={13}
              className={activeDay === 0 ? "text-white" : "text-amber-600"}
            />
            {poolPlans.length > 0 && (
              <span
                className={`flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-black ${
                  activeDay === 0
                    ? "bg-white text-amber-600"
                    : "bg-amber-500 text-white"
                }`}
              >
                {poolPlans.length}
              </span>
            )}
          </button>

          {/* Day 1, Day 2 ... */}
          {Array.from({ length: daysCount }).map((_, i) => (
            <button
              key={i + 1}
              onClick={() => setActiveDay(i + 1)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-black shadow-sm transition-all active:scale-95 ${
                activeDay === i + 1
                  ? "bg-rose-500 text-white shadow-rose-100"
                  : "bg-gray-50 text-gray-400/80 shadow-transparent hover:bg-gray-100/80"
              }`}
            >
              Day {i + 1}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Plans List Area */}
      <div className="relative flex-1 overflow-hidden">
        {isPlansLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="animate-spin text-rose-400" size={32} />
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeDay}
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              onDragStart={() => setIsDragging(true)}
              onDragEnd={handleDragEnd}
              className="custom-scrollbar h-full touch-pan-y space-y-4 overflow-y-auto p-4 pb-32"
            >
              {activeDay === 0 ? (
                /* 보관함 목록 */
                poolPlans.length === 0 ? (
                  <motion.div
                    variants={itemVariants}
                    initial="hidden"
                    animate="visible"
                    className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-gray-200 bg-gray-50/30 py-20 text-center"
                  >
                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-500 shadow-xs">
                      <Archive size={28} />
                    </div>
                    <h3 className="mb-1 text-sm font-bold text-gray-800">
                      보관함이 비어있어요
                    </h3>
                    <p className="max-w-xs text-[10px] leading-relaxed font-medium text-gray-400">
                      가고 싶은 장소를 미리 모아두세요.
                    </p>
                    <button
                      type="button"
                      onClick={handleAddPlan}
                      className="mt-3.5 flex items-center gap-1.5 rounded-xl bg-amber-500 p-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-amber-600 active:scale-95"
                    >
                      <Plus size={14} strokeWidth={2.5} />
                    </button>
                  </motion.div>
                ) : (
                  <div className="space-y-4">
                    {poolPlans.map((plan) => {
                      const Icon =
                        CATEGORY_ICONS[plan.category] || MoreHorizontal;

                      return (
                        <motion.div
                          key={plan.id}
                          variants={itemVariants}
                          initial="hidden"
                          animate="visible"
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleEditPlan(plan)}
                          className="group relative cursor-pointer overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm select-none"
                        >
                          <div className="flex">
                            <div className="flex w-16 shrink-0 flex-col items-center justify-center gap-2 border-r border-gray-50 bg-amber-50/20 py-4">
                              <div
                                className={`rounded-xl p-2 ${CATEGORY_COLORS[plan.category]}`}
                              >
                                <Icon size={18} />
                              </div>
                              <span className="rounded-md bg-amber-100/70 px-1.5 py-0.5 text-[9px] font-black text-amber-600">
                                보관중
                              </span>
                            </div>

                            <div className="min-w-0 flex-1 p-4 pr-10">
                              <div className="mb-1 flex items-start justify-between">
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[8px] font-black tracking-widest uppercase ${CATEGORY_COLORS[plan.category]}`}
                                >
                                  {CATEGORY_LABELS[plan.category]}
                                </span>
                              </div>
                              <h3 className="mb-1 truncate text-sm font-black text-gray-800">
                                {plan.place_name || "미정"}
                              </h3>
                              {plan.address && (
                                <div className="mb-2 flex items-center gap-1 text-gray-400">
                                  <MapPin size={10} />
                                  <p className="truncate text-[10px] font-medium">
                                    {plan.address}
                                  </p>
                                </div>
                              )}
                              {plan.memo && (
                                <div className="mb-2 rounded-xl bg-gray-50 p-2.5">
                                  <p className="line-clamp-2 text-[11px] font-bold text-gray-500">
                                    {plan.memo}
                                  </p>
                                </div>
                              )}

                              {/* Day 배치 액션 */}
                              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-gray-50 pt-2">
                                <span className="mr-1 shrink-0 text-[10px] font-bold text-gray-400">
                                  일정에 추가:
                                </span>
                                {Array.from({ length: daysCount }).map(
                                  (_, i) => (
                                    <button
                                      key={i + 1}
                                      type="button"
                                      onClick={(e) =>
                                        handleAssignToDay(e, plan, i + 1)
                                      }
                                      className="shrink-0 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600 transition-all hover:bg-rose-100 active:scale-95"
                                    >
                                      Day {i + 1}
                                    </button>
                                  ),
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 더보기 메뉴 버튼 */}
                          <div className="absolute top-2.5 right-2">
                            <button
                              type="button"
                              onClick={(e) => handleOpenPoolMenu(e, plan)}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 transition-all hover:bg-gray-100 hover:text-gray-600 active:scale-95"
                              title="더보기"
                            >
                              <MoreVertical size={18} />
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )
              ) : (plansByDay[activeDay] || []).length === 0 ? (
                <motion.div
                  variants={itemVariants}
                  initial="hidden"
                  animate="visible"
                  className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-gray-200 bg-gray-50/30 py-20 text-center"
                >
                  <Calendar className="mb-3 text-gray-200" size={48} />
                  <h3 className="mb-1 text-sm font-bold text-gray-800">
                    계획이 비어있어요
                  </h3>
                  <p className="text-[10px] font-medium text-gray-400">
                    이 날의 멋진 계획을 세워보세요!
                  </p>
                  {poolPlans.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveDay(0)}
                      className="mt-3.5 flex items-center gap-1.5 rounded-xl border border-amber-200/60 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-700 shadow-xs transition-all hover:bg-amber-100 active:scale-95"
                    >
                      <Archive size={13} className="text-amber-600" />
                      보관함 장소 가져오기 ({poolPlans.length})
                    </button>
                  )}
                </motion.div>
              ) : (
                <div className="space-y-4">
                  {/* 리스트 아이템들 */}
                  <div className="space-y-4">
                    {(plansByDay[activeDay] || []).map((plan) => {
                      const Icon =
                        CATEGORY_ICONS[plan.category] || MoreHorizontal;
                      const isUndecided =
                        !plan.place_name || plan.place_name === "미정";

                      return (
                        <motion.div
                          key={plan.id}
                          variants={itemVariants}
                          initial="hidden"
                          animate="visible"
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleEditPlan(plan)}
                          className="group relative cursor-pointer overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm select-none"
                        >
                          <div className="flex">
                            <div className="flex w-16 shrink-0 flex-col items-center justify-center gap-2 border-r border-gray-50 py-4">
                              <div
                                className={`rounded-xl p-2 ${CATEGORY_COLORS[plan.category]}`}
                              >
                                <Icon size={18} />
                              </div>
                              <div className="text-center">
                                <span className="block text-[10px] font-black text-gray-700">
                                  {plan.start_time?.slice(0, 5) || "--:--"}
                                </span>
                                <span className="block text-[8px] font-bold text-gray-300">
                                  ~
                                </span>
                                <span className="block text-[10px] font-black text-gray-400">
                                  {plan.end_time?.slice(0, 5) || "--:--"}
                                </span>
                              </div>
                            </div>

                            <div className="min-w-0 flex-1 p-4 pr-10">
                              <div className="mb-1 flex items-start justify-between">
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[8px] font-black tracking-widest uppercase ${CATEGORY_COLORS[plan.category]}`}
                                >
                                  {CATEGORY_LABELS[plan.category]}
                                </span>
                              </div>
                              <h3
                                className={`mb-1 truncate text-sm font-black ${isUndecided ? "text-gray-300" : "text-gray-800"}`}
                              >
                                {plan.place_name || "미정"}
                              </h3>
                              {plan.address && (
                                <div className="mb-2 flex items-center gap-1 text-gray-400">
                                  <MapPin size={10} />
                                  <p className="truncate text-[10px] font-medium">
                                    {plan.address}
                                  </p>
                                </div>
                              )}
                              {plan.memo && (
                                <div className="rounded-xl bg-gray-50 p-2.5">
                                  <p className="line-clamp-2 text-[11px] font-bold text-gray-500">
                                    {plan.memo}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* 더보기 메뉴 버튼 */}
                          <div className="absolute top-2.5 right-2">
                            <button
                              type="button"
                              onClick={(e) => handleOpenScheduleMenu(e, plan)}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 transition-all hover:bg-gray-100 hover:text-gray-600 active:scale-95"
                              title="더보기"
                            >
                              <MoreVertical size={18} />
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      <PlanItemModal
        isOpen={isPlanModalOpen}
        tripId={trip.id}
        dayNumber={activeDay}
        daysCount={daysCount}
        dayPlans={plansByDay[activeDay] || []}
        plan={editingPlan}
        onClose={() => setIsPlanModalOpen(false)}
      />

      <TripMapModal
        isOpen={isMapModalOpen}
        onClose={() => setIsMapModalOpen(false)}
        plans={plans || []}
        daysCount={daysCount}
        activeDay={activeDay === 0 ? 1 : activeDay}
        setActiveDay={setActiveDay}
      />

      <VisitForm
        isOpen={isVisitFormOpen}
        placeName={selectedPlanForCert?.place_name || ""}
        placeAddress={selectedPlanForCert?.address || ""}
        kakaoPlace={
          selectedPlanForCert
            ? {
                id: `plan_${selectedPlanForCert.id}`,
                place_name: selectedPlanForCert.place_name || "",
                address_name: selectedPlanForCert.address || "",
                road_address_name: selectedPlanForCert.address || "",
                x: String(selectedPlanForCert.lng || 0),
                y: String(selectedPlanForCert.lat || 0),
                category_group_name: selectedPlanForCert.category || "",
                category_name: selectedPlanForCert.category || "",
                category_group_code: "",
                phone: "",
                place_url: "",
                distance: "",
              }
            : undefined
        }
        initialDate={(() => {
          if (!selectedPlanForCert) return undefined;
          const start = new Date(trip.start_date);
          const dateObj = new Date(start);
          dateObj.setDate(start.getDate() + (activeDay - 1));
          return dateObj.toISOString().split("T")[0];
        })()}
        onClose={() => {
          setIsVisitFormOpen(false);
          setSelectedPlanForCert(null);
        }}
        onSuccess={() => {
          setIsVisitFormOpen(false);
          setSelectedPlanForCert(null);
        }}
      />
    </div>
  );
}
