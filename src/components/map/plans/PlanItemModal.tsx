import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  Search,
  MapPin,
  Utensils,
  Car,
  Coffee,
  Bed,
  MoreHorizontal,
  Camera,
  Clock,
  AlignLeft,
  Flag,
  Equal,
  Archive,
} from "lucide-react";
import TimePicker from "../../common/TimePicker";
import { useTripPlans } from "../../../hooks";
import { TripPlan } from "../../../types";
import { usePlaceSearch, KakaoPlace } from "../../../hooks";
import BaseModal from "../../common/BaseModal";
import Button from "../../common/Button";
import Input from "../../common/Input";
import Textarea from "../../common/Textarea";

interface PlanItemModalProps {
  isOpen: boolean;
  tripId: string;
  dayNumber: number;
  daysCount: number;
  dayPlans: TripPlan[];
  plan: TripPlan | null;
  onClose: () => void;
}

const CATEGORIES = [
  { id: "restaurant", label: "식당", icon: Utensils },
  { id: "transport", label: "이동", icon: Car },
  { id: "cafe", label: "카페", icon: Coffee },
  { id: "accommodation", label: "숙소", icon: Bed },
  { id: "activity", label: "체험", icon: Camera },
  { id: "etc", label: "기타", icon: MoreHorizontal },
];

const CATEGORY_STYLES: Record<string, string> = {
  restaurant: "text-orange-500 bg-white border-orange-200 ring-orange-200",
  transport: "text-blue-500 bg-white border-blue-200 ring-blue-200",
  cafe: "text-amber-500 bg-white border-amber-200 ring-amber-200",
  accommodation: "text-indigo-500 bg-white border-indigo-200 ring-indigo-200",
  activity: "text-rose-500 bg-white border-rose-200 ring-rose-200",
  etc: "text-gray-500 bg-white border-gray-200 ring-gray-200",
};

const CATEGORY_ACTIVE_COLORS: Record<string, string> = {
  restaurant: "bg-orange-500",
  transport: "bg-blue-500",
  cafe: "bg-amber-500",
  accommodation: "bg-indigo-500",
  activity: "bg-rose-500",
  etc: "bg-gray-500",
};

const CATEGORY_FOCUS_STYLES: Record<string, string> = {
  restaurant: "focus:border-orange-200 focus:ring-orange-200",
  transport: "focus:border-blue-200 focus:ring-blue-200",
  cafe: "focus:border-amber-200 focus:ring-amber-200",
  accommodation: "focus:border-indigo-200 focus:ring-indigo-200",
  activity: "focus:border-rose-200 focus:ring-rose-200",
  etc: "focus:border-gray-200 focus:ring-gray-200",
};

export default function PlanItemModal({
  isOpen,
  tripId,
  dayNumber,
  daysCount,
  dayPlans,
  plan,
  onClose,
}: PlanItemModalProps) {
  const { createPlan, updatePlan } = useTripPlans(tripId);
  const isSubmitting = createPlan.isPending || updatePlan.isPending;
  const { searchPlaces, results, isSearching } = usePlaceSearch();

  const [category, setCategory] = useState(plan?.category || "restaurant");
  const [startTime, setStartTime] = useState<string | null>(
    plan?.start_time || "12:00",
  );
  const [endTime, setEndTime] = useState<string | null>(
    plan?.end_time || "13:00",
  );
  const [memo, setMemo] = useState(plan?.memo || "");
  const [placeName, setPlaceName] = useState(plan?.place_name || "");
  const [address, setAddress] = useState(plan?.address || "");
  const [lat, setLat] = useState(plan?.lat || 0);
  const [lng, setLng] = useState(plan?.lng || 0);
  const [selectedDayNumber, setSelectedDayNumber] = useState(dayNumber);

  const [searchKeyword, setSearchKeyword] = useState("");
  const [showSearchResults, setShowSearchResults] = useState(false);

  const calculateDefaultTimes = () => {
    const timedPlans = [...dayPlans]
      .filter((p) => p.end_time)
      .sort((a, b) => (a.end_time || "").localeCompare(b.end_time || ""));

    if (timedPlans.length > 0) {
      const lastPlan = timedPlans[timedPlans.length - 1];
      const lastEndTime = lastPlan.end_time!;

      const [hours, minutes] = lastEndTime.split(":").map(Number);
      const newEndHours = (hours + 1) % 24;
      const formattedEndTime = `${String(newEndHours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;

      return { start: lastEndTime, end: formattedEndTime };
    }

    return { start: "12:00", end: "13:00" };
  };

  useEffect(() => {
    if (plan) {
      setCategory(plan.category);
      setStartTime(plan.start_time?.slice(0, 5) || null);
      setEndTime(plan.end_time?.slice(0, 5) || null);
      setMemo(plan.memo || "");
      setPlaceName(plan.place_name || "");
      setAddress(plan.address || "");
      setLat(plan.lat || 0);
      setLng(plan.lng || 0);
      setSelectedDayNumber(plan.day_number);
    } else {
      const defaults = calculateDefaultTimes();
      setCategory("restaurant");
      setStartTime(defaults.start.slice(0, 5));
      setEndTime(defaults.end.slice(0, 5));
      setMemo("");
      setPlaceName("");
      setAddress("");
      setLat(0);
      setLng(0);
      setSelectedDayNumber(dayNumber);
    }
  }, [plan, isOpen, dayNumber, dayPlans]);

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchKeyword.trim()) return;
    searchPlaces(searchKeyword);
    setShowSearchResults(true);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSearch();
    }
  };

  const handleSelectPlace = (place: KakaoPlace) => {
    setPlaceName(place.place_name);
    setAddress(place.road_address_name || place.address_name);
    setLat(parseFloat(place.y));
    setLng(parseFloat(place.x));
    setShowSearchResults(false);
    setSearchKeyword("");
  };

  const handleClearPlace = () => {
    setPlaceName("");
    setAddress("");
    setLat(0);
    setLng(0);
  };

  const setPlaceUndecided = () => {
    setPlaceName("미정");
    setAddress("");
    setLat(0);
    setLng(0);
    setSearchKeyword("");
    setShowSearchResults(false);
  };

  const setTimeUndecided = () => {
    setStartTime(null);
    setEndTime(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const finalPlaceName = placeName.trim() || "미정";

    try {
      const payload = {
        trip_id: tripId,
        day_number: selectedDayNumber,
        category,
        start_time: startTime || null,
        end_time: endTime || null,
        memo,
        place_name: finalPlaceName,
        address,
        lat,
        lng,
        order_index: plan?.order_index || 0,
      };

      if (plan) {
        await updatePlan.mutateAsync({ id: plan.id, ...payload });
      } else {
        await createPlan.mutateAsync(payload);
      }
      onClose();
    } catch (err: any) {
      alert(err.message || "오류가 발생했습니다.");
    }
  };

  const footerContent = (
    <Button
      onClick={handleSubmit}
      disabled={isSubmitting}
      variant="primary"
      icon={
        isSubmitting ? (
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        ) : (
          <Check size={20} strokeWidth={3} />
        )
      }
    >
      {plan ? "일정 수정하기" : "일정 저장하기"}
    </Button>
  );

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      title={plan ? "계획 수정" : "새로운 계획"}
      icon={Flag}
      contentClassName="bg-white p-6"
      footer={footerContent}
    >
      <div className="space-y-6 pb-4">
        {/* Day Selection */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedDayNumber(0)}
            className={`flex shrink-0 items-center gap-1.5 rounded-2xl px-4 py-2.5 text-[12px] font-black transition-all ${
              selectedDayNumber === 0
                ? "bg-amber-500 text-white shadow-lg shadow-amber-100"
                : "border border-amber-200/50 bg-amber-50 text-amber-700/80 hover:bg-amber-100/80"
            }`}
          >
            <Archive
              size={14}
              className={
                selectedDayNumber === 0 ? "text-white" : "text-amber-600"
              }
            />
          </button>
          {Array.from({ length: daysCount }).map((_, i) => (
            <button
              key={i + 1}
              type="button"
              onClick={() => setSelectedDayNumber(i + 1)}
              className={`shrink-0 rounded-2xl px-5 py-2.5 text-[12px] font-black transition-all ${
                selectedDayNumber === i + 1
                  ? "bg-rose-500 text-white shadow-lg shadow-rose-100"
                  : "bg-gray-50 text-gray-400 hover:bg-gray-100"
              }`}
            >
              Day {i + 1}
            </button>
          ))}
        </div>

        {/* Category Grid */}
        <div className="grid grid-cols-3 gap-2">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = category === cat.id;
            const style = CATEGORY_STYLES[cat.id];
            const activeColor = CATEGORY_ACTIVE_COLORS[cat.id];

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 transition-all duration-200 outline-none ${
                  active
                    ? `${style} shadow-sm ring-2`
                    : `border-transparent bg-gray-50 opacity-60 hover:bg-gray-100 hover:opacity-100 focus:bg-white focus:opacity-100 focus:ring-2 ${CATEGORY_FOCUS_STYLES[cat.id]}`
                }`}
              >
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full shadow-sm transition-colors ${
                    active
                      ? `${activeColor} text-white`
                      : "bg-white text-gray-400"
                  }`}
                >
                  <Icon size={14} />
                </div>
                <span className="text-[10px] font-black text-gray-700">
                  {cat.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Time Section */}
        {selectedDayNumber === 0 ? (
          <></>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-black tracking-wider text-gray-400"></span>
              <div className="flex items-center gap-3">
                {startTime && startTime !== endTime ? (
                  <button
                    type="button"
                    onClick={() => setEndTime(startTime)}
                    className="flex items-center gap-1 text-[10px] font-bold text-gray-400 transition-colors hover:text-rose-500"
                  >
                    <Equal size={10} />
                    시작시간과 같게
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={setTimeUndecided}
                  className="flex items-center gap-1 text-[10px] font-bold text-gray-400 transition-colors hover:text-rose-500"
                >
                  <Clock size={10} />
                  나중에 정하기
                </button>
              </div>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TimePicker
                  value={startTime || ""}
                  onChange={(time) => {
                    setStartTime(time);
                    if (endTime && time > endTime) setEndTime(time);
                  }}
                />
              </div>
              <span className="self-end px-1 pb-4 text-sm font-extrabold text-gray-500">
                →
              </span>
              <div className="flex-1">
                <TimePicker
                  value={endTime || ""}
                  isEndTime
                  onChange={(time) => {
                    setEndTime(time);
                    if (startTime && time < startTime) setEndTime(startTime);
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Place Section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-black tracking-wider text-gray-400"></span>
            {!placeName && (
              <button
                type="button"
                onClick={setPlaceUndecided}
                className="flex items-center gap-1 text-[10px] font-bold text-gray-400 transition-colors hover:text-rose-500"
              >
                <MapPin size={10} />
                장소 미정
              </button>
            )}
          </div>

          {!placeName ? (
            <div className="flex gap-2">
              <Input
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                onFocus={() => {
                  if (results.length > 0) setShowSearchResults(true);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="어디로 가시나요?"
                className="font-bold"
                wrapperClassName="flex-1"
                leftIcon={<Search size={16} />}
              />
              <button
                type="button"
                onClick={() => handleSearch()}
                disabled={isSearching}
                className="rounded-2xl bg-gray-800 px-5 text-xs font-black text-white shadow-md shadow-gray-100 transition-all active:scale-95"
              >
                검색
              </button>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="group relative rounded-[20px] border border-gray-100/50 bg-gray-50 p-4"
            >
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-white p-2.5 text-rose-500 shadow-sm">
                  <MapPin size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="mb-0.5 text-[13px] font-black text-gray-800">
                    {placeName}
                  </h4>
                  <p className="truncate text-[10px] font-bold text-gray-400">
                    {address || "상세 주소 정보 없음"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearPlace}
                  className="self-center rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-[10px] font-bold text-gray-400 shadow-sm transition-colors hover:text-rose-500"
                >
                  재검색
                </button>
              </div>
            </motion.div>
          )}

          {/* Search Results */}
          <AnimatePresence>
            {!placeName && showSearchResults && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mt-2 flex max-h-[280px] flex-col overflow-hidden rounded-[24px] border border-gray-100 bg-white shadow-xl"
              >
                <div className="custom-scrollbar flex-1 overflow-y-auto">
                  {isSearching ? (
                    <div className="p-10 text-center">
                      <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-rose-50 border-t-rose-500"></div>
                    </div>
                  ) : results.length > 0 ? (
                    <ul className="divide-y divide-gray-50">
                      {results.map((r) => (
                        <li
                          key={r.id}
                          onClick={() => handleSelectPlace(r)}
                          className="cursor-pointer p-5 transition-colors hover:bg-rose-50/50"
                        >
                          <h5 className="text-xs font-black text-gray-800">
                            {r.place_name}
                          </h5>
                          <p className="mt-1 truncate text-[10px] font-bold text-gray-400">
                            {r.road_address_name || r.address_name}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="p-10 text-center text-[10px] font-black tracking-widest text-gray-300 uppercase">
                      검색 결과가 없습니다
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSearchResults(false)}
                  className="w-full border-t border-gray-100 bg-gray-50 py-3 text-[10px] font-black tracking-tighter text-gray-400 uppercase transition-colors hover:text-gray-600"
                >
                  닫기
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Memo Section */}
        <div className="relative">
          <Textarea
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="간단한 메모를 남겨주세요"
            className="min-h-[120px] font-bold"
          />
          <div className="pointer-events-none absolute right-5 bottom-5 text-gray-200">
            <AlignLeft size={20} />
          </div>
        </div>
      </div>
    </BaseModal>
  );
}
