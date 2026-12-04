import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  Share2,
  Archive,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  MapPin,
  Loader2,
  AlertCircle,
  Star,
  Utensils,
  Coffee,
  Bed,
  Camera,
  Car,
  ShoppingBag,
  MoreHorizontal,
} from "lucide-react";
import {
  useTrips,
  useTripPlans,
  useCouple,
  getKakaoPlaceCategory,
} from "../hooks";
import { useQueryClient } from "@tanstack/react-query";
import { useKakaoLoader } from "react-kakao-maps-sdk";
import { supabase } from "../lib/supabase";
import { parseSharedIncomingData } from "../utils/shareReceiverUtils";
import { getKSTDateString } from "../utils/dateUtils";
import { parseTripTitle } from "../utils/tripHelpers";
import { useToast } from "../context/ToastContext";
import Button from "../components/common/Button";
import Input from "../components/common/Input";
import type { Trip } from "../types";

const TRIP_CATEGORIES = [
  { id: "restaurant", label: "식당", icon: Utensils },
  { id: "transport", label: "이동", icon: Car },
  { id: "cafe", label: "카페", icon: Coffee },
  { id: "accommodation", label: "숙소", icon: Bed },
  { id: "activity", label: "체험", icon: Camera },
  { id: "etc", label: "기타", icon: MoreHorizontal },
];

const WISHLIST_CATEGORIES = [
  { id: "맛집", label: "맛집", icon: Utensils },
  { id: "카페", label: "카페", icon: Coffee },
  { id: "관광지", label: "관광지", icon: Camera },
  { id: "숙소", label: "숙소", icon: Bed },
  { id: "쇼핑", label: "쇼핑", icon: ShoppingBag },
  { id: "기타", label: "기타", icon: MoreHorizontal },
];

const CATEGORY_STYLES: Record<string, string> = {
  restaurant: "text-orange-500 bg-white border-orange-200 ring-orange-200",
  transport: "text-blue-500 bg-white border-blue-200 ring-blue-200",
  cafe: "text-amber-500 bg-white border-amber-200 ring-amber-200",
  accommodation: "text-indigo-500 bg-white border-indigo-200 ring-indigo-200",
  activity: "text-rose-500 bg-white border-rose-200 ring-rose-200",
  etc: "text-gray-500 bg-white border-gray-200 ring-gray-200",
  맛집: "text-orange-500 bg-white border-orange-200 ring-orange-200",
  쇼핑: "text-blue-500 bg-white border-blue-200 ring-blue-200",
  카페: "text-amber-500 bg-white border-amber-200 ring-amber-200",
  숙소: "text-indigo-500 bg-white border-indigo-200 ring-indigo-200",
  관광지: "text-rose-500 bg-white border-rose-200 ring-rose-200",
  기타: "text-gray-500 bg-white border-gray-200 ring-gray-200",
};

const CATEGORY_ACTIVE_COLORS: Record<string, string> = {
  restaurant: "bg-orange-500",
  transport: "bg-blue-500",
  cafe: "bg-amber-500",
  accommodation: "bg-indigo-500",
  activity: "bg-rose-500",
  etc: "bg-gray-500",
  맛집: "bg-orange-500",
  쇼핑: "bg-blue-500",
  카페: "bg-amber-500",
  숙소: "bg-indigo-500",
  관광지: "bg-rose-500",
  기타: "bg-gray-500",
};

const CATEGORY_FOCUS_STYLES: Record<string, string> = {
  restaurant: "focus:border-orange-200 focus:ring-orange-200",
  transport: "focus:border-blue-200 focus:ring-blue-200",
  cafe: "focus:border-amber-200 focus:ring-amber-200",
  accommodation: "focus:border-indigo-200 focus:ring-indigo-200",
  activity: "focus:border-rose-200 focus:ring-rose-200",
  etc: "focus:border-gray-200 focus:ring-gray-200",
  맛집: "focus:border-orange-200 focus:ring-orange-200",
  쇼핑: "focus:border-blue-200 focus:ring-blue-200",
  카페: "focus:border-amber-200 focus:ring-amber-200",
  숙소: "focus:border-indigo-200 focus:ring-indigo-200",
  관광지: "focus:border-rose-200 focus:ring-rose-200",
  기타: "focus:border-gray-200 focus:ring-gray-200",
};

// 카카오/위시리스트 한글 카테고리 -> 여행 스케줄 영문 카테고리 매핑
const KAKAO_TO_TRIP_CATEGORY: Record<string, string> = {
  맛집: "restaurant",
  카페: "cafe",
  숙소: "accommodation",
  관광지: "activity",
  쇼핑: "etc",
  기타: "etc",
};

// 여행 스케줄 영문 카테고리 -> 위시리스트 한글 카테고리 매핑
const TRIP_TO_WISHLIST_CATEGORY: Record<string, string> = {
  restaurant: "맛집",
  cafe: "카페",
  accommodation: "숙소",
  activity: "관광지",
  transport: "기타",
  etc: "기타",
};

function getTripDaysCount(trip: Trip): number {
  const start = new Date(trip.start_date);
  const end = new Date(trip.end_date);
  const diffTime = Math.abs(end.getTime() - start.getTime());
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
}

export default function ShareReceiver() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { couple } = useCouple();
  const { showToast } = useToast();
  const { trips, isTripsLoading } = useTrips();

  // 카카오맵 SDK 로더 로드
  const [kakaoLoading] = useKakaoLoader({
    appkey: import.meta.env.VITE_KAKAO_MAP_API_KEY,
    libraries: ["services", "clusterer", "drawing"],
  });

  // 저장 목적지 유형: "trip" (여행 스케줄/보관함) vs "wishlist" (가고 싶은 곳)
  const [targetDestination, setTargetDestination] = useState<
    "trip" | "wishlist"
  >("wishlist");

  // 1. 수신된 공유 데이터 파싱
  const parsedData = useMemo(() => {
    return parseSharedIncomingData({
      title: searchParams.get("title"),
      text: searchParams.get("text"),
      url: searchParams.get("url"),
    });
  }, [searchParams]);

  // 2. 여행 목록 정렬 (진행 중 > 가까운 예정 여행 > 최근 지난 여행)
  const sortedTrips = useMemo(() => {
    if (!trips || trips.length === 0) {
      return [];
    }
    const today = getKSTDateString();

    const ongoing = trips.filter(
      (t) => t.start_date <= today && t.end_date >= today,
    );
    const upcoming = trips
      .filter((t) => t.start_date > today)
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
    const past = trips
      .filter((t) => t.end_date < today)
      .sort((a, b) => b.start_date.localeCompare(a.start_date));

    return [...ongoing, ...upcoming, ...past];
  }, [trips]);

  const defaultTrip = sortedTrips[0] || null;
  const [selectedTripId, setSelectedTripId] = useState<string>("");
  const [visibleTripCount, setVisibleTripCount] = useState<number>(3);

  const visibleTrips = useMemo(() => {
    return sortedTrips.slice(0, visibleTripCount);
  }, [sortedTrips, visibleTripCount]);

  const remainingTripCount = Math.max(0, sortedTrips.length - visibleTripCount);

  useEffect(() => {
    if (defaultTrip && !selectedTripId) {
      setSelectedTripId(defaultTrip.id);
    }
  }, [defaultTrip, selectedTripId]);

  // 3. 입력 폼 상태
  const [placeName, setPlaceName] = useState(parsedData.placeName);
  const [address, setAddress] = useState(parsedData.address);
  const [category, setCategory] = useState(parsedData.category);
  // targetDay: 0 = 장소 보관함, 1 이상 = 해당 Day
  const [targetDay, setTargetDay] = useState<number>(0);

  // URL 파라미터가 변경되거나 parsedData가 바뀔 때 폼 상태 동기화
  useEffect(() => {
    setPlaceName(parsedData.placeName);
    setAddress(parsedData.address);
    setCategory(parsedData.category);
  }, [parsedData]);

  const { createPlan } = useTripPlans(selectedTripId);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 카카오 장소 검색 상태 및 결과 (가고 싶은 곳 매핑용)
  const [kakaoPlace, setKakaoPlace] = useState<{
    id: string;
    place_name: string;
    address: string;
    lat: number;
    lng: number;
    category: string;
  } | null>(null);
  const [isSearchingKakao, setIsSearchingKakao] = useState(false);
  const [kakaoSearchError, setKakaoSearchError] = useState<string | null>(null);

  // 카카오 장소 검색 자동 연동 함수
  const searchKakaoKeyword = useCallback(
    (keyword: string, fallbackAddress?: string) => {
      if (!keyword.trim()) {
        setKakaoPlace(null);
        setKakaoSearchError(null);
        return;
      }
      if (
        typeof window === "undefined" ||
        !window.kakao ||
        !window.kakao.maps ||
        !window.kakao.maps.services
      ) {
        return;
      }

      setIsSearchingKakao(true);
      setKakaoPlace(null);
      setKakaoSearchError(null);
      const ps = new window.kakao.maps.services.Places();

      // 1차: 장소명 + 주소로 정확 검색 시도
      const query = fallbackAddress ? `${fallbackAddress} ${keyword}` : keyword;

      ps.keywordSearch(query, (data: any[], status: any) => {
        if (
          status === window.kakao.maps.services.Status.OK &&
          data.length > 0
        ) {
          const item = data[0];
          const normalizedCategory = getKakaoPlaceCategory({
            category_group_name: item.category_group_name,
            category_name: item.category_name,
          });

          const newAddress = item.road_address_name || item.address_name;
          setKakaoPlace({
            id: item.id,
            place_name: item.place_name,
            address: newAddress,
            lat: parseFloat(item.y),
            lng: parseFloat(item.x),
            category: normalizedCategory,
          });
          // 카카오맵 검색 결과로 장소명, 주소, 카테고리를 자동 채움
          setPlaceName(item.place_name);
          setAddress(newAddress);
          setCategory(normalizedCategory);
          setKakaoSearchError(null);
          setIsSearchingKakao(false);
        } else {
          // 2차: 장소명만으로 재검색
          ps.keywordSearch(keyword, (data2: any[], status2: any) => {
            if (
              status2 === window.kakao.maps.services.Status.OK &&
              data2.length > 0
            ) {
              const item = data2[0];
              const normalizedCategory = getKakaoPlaceCategory({
                category_group_name: item.category_group_name,
                category_name: item.category_name,
              });

              const newAddress = item.road_address_name || item.address_name;
              setKakaoPlace({
                id: item.id,
                place_name: item.place_name,
                address: newAddress,
                lat: parseFloat(item.y),
                lng: parseFloat(item.x),
                category: normalizedCategory,
              });
              // 카카오맵 검색 결과로 장소명, 주소, 카테고리를 자동 채움
              setPlaceName(item.place_name);
              setAddress(newAddress);
              setCategory(normalizedCategory);
              setKakaoSearchError(null);
            } else {
              setKakaoPlace(null);
              setKakaoSearchError(
                "카카오맵에서 일치하는 장소를 찾을 수 없습니다. 장소명을 확인해주세요.",
              );
            }
            setIsSearchingKakao(false);
          });
        }
      });
    },
    [],
  );

  // parsedData 로드 시 또는 카카오맵 로드 시 자동 검색
  const hasAutoSearched = useRef(false);
  useEffect(() => {
    if (!kakaoLoading && parsedData.placeName && !hasAutoSearched.current) {
      hasAutoSearched.current = true;
      searchKakaoKeyword(parsedData.placeName, parsedData.address);
    }
  }, [kakaoLoading, parsedData, searchKakaoKeyword]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple?.id) {
      showToast("커플 연결 정보를 확인할 수 없습니다.", "error");
      return;
    }

    const finalPlaceName = placeName.trim() || "공유된 장소";
    setIsSubmitting(true);

    try {
      // 카카오 장소 검색이 반드시 성공해야만 저장 허용
      if (!kakaoPlace) {
        throw new Error(
          "카카오맵에서 장소를 찾을 수 없어 저장할 수 없습니다. 장소명을 다시 확인해주세요.",
        );
      }

      if (targetDestination === "wishlist") {
        // [A] 가고 싶은 곳(Wishlist)에 저장
        const wishlistCategory =
          TRIP_TO_WISHLIST_CATEGORY[category] || category || "기타";

        const { error } = await supabase.from("places").insert({
          couple_id: couple.id,
          kakao_place_id: kakaoPlace.id,
          name: kakaoPlace.place_name,
          address: kakaoPlace.address,
          lat: kakaoPlace.lat,
          lng: kakaoPlace.lng,
          status: "wishlist",
          category: wishlistCategory,
        });

        if (error) {
          if (error.code === "23505") {
            throw new Error("이미 가고 싶은 곳에 추가되어 있는 장소입니다.");
          }
          throw error;
        }

        queryClient.invalidateQueries({ queryKey: ["places_data", couple.id] });
        showToast(
          `'${kakaoPlace.place_name}'를 가고 싶은 곳에 담았어요!`,
          "success",
        );
        navigate("/places?tab=wishlist", { replace: true });
      } else {
        // [B] 여행 계획(스케줄 또는 장소 보관함)에 저장
        if (!selectedTripId) {
          showToast("저장할 여행을 선택해주세요.", "error");
          setIsSubmitting(false);
          return;
        }

        const tripCategory =
          KAKAO_TO_TRIP_CATEGORY[category] || category || "etc";

        await createPlan.mutateAsync({
          trip_id: selectedTripId,
          day_number: targetDay,
          category: tripCategory,
          start_time: targetDay === 0 ? null : "12:00",
          end_time: targetDay === 0 ? null : "13:00",
          memo: null,
          place_name: kakaoPlace.place_name || finalPlaceName,
          address: kakaoPlace.address || address.trim() || null,
          lat: kakaoPlace.lat,
          lng: kakaoPlace.lng,
          order_index: 0,
        });

        showToast(
          targetDay === 0
            ? `'${kakaoPlace.place_name}'를 여행 장소 보관함에 담았어요!`
            : `'${kakaoPlace.place_name}'를 Day ${targetDay} 일정에 담았어요!`,
          "success",
        );

        navigate(`/places?tab=plans&tripId=${selectedTripId}`, {
          replace: true,
        });
      }
    } catch (err: any) {
      showToast(err.message || "장소 저장에 실패했습니다.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="custom-scrollbar flex h-full flex-col overflow-y-auto bg-gray-50 pb-10">
      {/* Top Bar */}
      <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white px-4 py-3 shadow-2xs">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="-ml-2 rounded-xl p-2 text-gray-400 transition-all hover:bg-gray-50 hover:text-gray-700"
        >
          <ChevronLeft size={22} />
        </button>
        <h1 className="flex items-center gap-1.5 text-base font-extrabold text-gray-800">
          <Share2 size={16} className="text-rose-500" />
          외부 앱에서 장소 가져오기
        </h1>
        <div className="w-8" />
      </div>

      {/* Main Content Area */}
      <div className="mx-auto w-full max-w-xl space-y-4 p-4">
        {/* 목적지 선택 탭 (가고 싶은 곳 vs 여행 스케줄) */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-gray-100 bg-white p-2 shadow-2xs">
          <button
            type="button"
            onClick={() => setTargetDestination("wishlist")}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-black transition-all active:scale-[0.98] ${
              targetDestination === "wishlist"
                ? "bg-rose-500 text-white shadow-xs"
                : "bg-gray-50 text-gray-500 hover:bg-gray-100"
            }`}
          >
            <Star
              size={14}
              className={
                targetDestination === "wishlist"
                  ? "text-white"
                  : "text-amber-500"
              }
              fill="currentColor"
            />
            <span>가고 싶은 곳 (위시리스트)</span>
          </button>

          <button
            type="button"
            onClick={() => setTargetDestination("trip")}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-black transition-all active:scale-[0.98] ${
              targetDestination === "trip"
                ? "bg-rose-500 text-white shadow-xs"
                : "bg-gray-50 text-gray-500 hover:bg-gray-100"
            }`}
          >
            <Archive
              size={14}
              className={
                targetDestination === "trip" ? "text-white" : "text-amber-600"
              }
            />
            <span>여행 계획 / 보관함</span>
          </button>
        </div>

        {targetDestination === "trip" && isTripsLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="mb-2 animate-spin text-rose-500" size={32} />
            <p className="text-xs font-bold text-gray-400">
              여행 목록을 불러오는 중...
            </p>
          </div>
        ) : targetDestination === "trip" && trips.length === 0 ? (
          <div className="space-y-4 rounded-3xl border border-gray-100 bg-white p-8 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
              <AlertCircle size={28} />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-gray-800">
                등록된 여행 계획이 없어요
              </h2>
              <p className="mt-1 text-xs text-gray-400">
                스케줄에 담으려면 먼저 여행 계획을 하나 만들어주세요!
              </p>
            </div>
            <div className="flex justify-center gap-2">
              <Button
                variant="outline"
                onClick={() => setTargetDestination("wishlist")}
              >
                가고 싶은 곳에 저장하기
              </Button>
              <Button
                variant="primary"
                onClick={() => navigate("/places?tab=plans")}
              >
                여행 계획 만들기
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* 여행 계획 및 저장 위치 선택 카드 (targetDestination === 'trip'일 때만 노출) */}
            {targetDestination === "trip" && (
              <div className="space-y-3 rounded-3xl border border-gray-100 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-black text-gray-500">
                    <Calendar size={14} className="text-rose-500" />
                    어디에 담을까요?
                  </span>
                  <span className="text-[10px] font-bold text-gray-400">
                    {targetDay === 0 ? "장소 보관함" : `Day ${targetDay}`}
                  </span>
                </div>

                <div className="space-y-2">
                  {visibleTrips.map((trip) => {
                    const isSelected = selectedTripId === trip.id;
                    const { rawTitle } = parseTripTitle(trip.title);
                    const tripDaysCount = getTripDaysCount(trip);
                    const today = getKSTDateString();
                    const isOngoing =
                      trip.start_date <= today && trip.end_date >= today;
                    const isUpcoming = trip.start_date > today;

                    return (
                      <div
                        key={trip.id}
                        className={`overflow-hidden rounded-2xl border transition-all ${
                          isSelected
                            ? "border-rose-200 bg-rose-50/35 shadow-2xs"
                            : "border-gray-100 bg-gray-50/70"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!isSelected) {
                              setSelectedTripId(trip.id);
                              if (targetDay > tripDaysCount) {
                                setTargetDay(0);
                              }
                            }
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition-colors hover:bg-white/60"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-extrabold text-gray-800">
                                {rawTitle}
                              </span>
                              {isOngoing && (
                                <span className="shrink-0 rounded-md bg-rose-100 px-1.5 py-0.5 text-[9px] font-black text-rose-600">
                                  진행 중
                                </span>
                              )}
                              {isUpcoming && (
                                <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[9px] font-black text-amber-700">
                                  예정
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[10px] font-medium text-gray-400">
                              {trip.start_date} ~ {trip.end_date}
                            </p>
                          </div>
                          <ChevronDown
                            size={16}
                            className={`shrink-0 text-gray-400 transition-transform duration-200 ${
                              isSelected ? "rotate-180 text-rose-500" : ""
                            }`}
                          />
                        </button>

                        {isSelected && (
                          <div className="flex flex-wrap gap-1.5 border-t border-rose-100/80 px-3 pt-2.5 pb-3">
                            <button
                              type="button"
                              onClick={() => setTargetDay(0)}
                              className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black transition-all ${
                                targetDay === 0
                                  ? "bg-amber-500 text-white shadow-xs"
                                  : "border border-amber-200/80 bg-white text-amber-800 hover:bg-amber-50"
                              }`}
                            >
                              <Archive size={12} />
                              <span>보관함</span>
                            </button>

                            {Array.from({ length: tripDaysCount }).map(
                              (_, i) => {
                                const day = i + 1;
                                return (
                                  <button
                                    key={day}
                                    type="button"
                                    onClick={() => setTargetDay(day)}
                                    className={`rounded-xl px-3 py-1.5 text-xs font-black transition-all ${
                                      targetDay === day
                                        ? "bg-rose-500 text-white shadow-xs"
                                        : "border border-gray-200/80 bg-white text-gray-600 hover:bg-gray-50"
                                    }`}
                                  >
                                    Day {day}
                                  </button>
                                );
                              },
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {remainingTripCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setVisibleTripCount((prev) => prev + 3)}
                      className="flex w-full items-center justify-center gap-1 rounded-2xl border border-gray-100 bg-gray-50/80 py-2.5 text-xs font-extrabold text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700"
                    >
                      <ChevronDown size={14} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 3. 장소 상세 정보 카드 */}
            <div className="space-y-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-xs">
              {/* 카카오 연동 검색 결과 및 상태 */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-gray-700">
                  장소 세부 정보
                </span>
                {isSearchingKakao && (
                  <span className="flex items-center gap-1 text-[10px] font-bold text-rose-500">
                    <Loader2 size={12} className="animate-spin" />
                    카카오맵에서 장소를 찾는 중...
                  </span>
                )}
              </div>

              {kakaoSearchError && (
                <div className="flex items-center gap-2 rounded-2xl border border-rose-100 bg-rose-50/80 p-3 text-rose-600">
                  <AlertCircle size={16} className="shrink-0 text-rose-500" />
                  <p className="text-xs leading-tight font-bold">
                    {kakaoSearchError}
                  </p>
                </div>
              )}

              {/* 장소명 (카카오맵 연동 결과 읽기 전용) */}
              <Input
                label="장소명"
                placeholder={
                  isSearchingKakao ? "카카오맵에서 장소를 찾는 중..." : "장소명"
                }
                value={placeName}
                readOnly
                className="cursor-default bg-gray-100/70 font-bold text-gray-700 select-all focus:border-transparent focus:ring-0"
                required
              />

              {/* 카테고리 (카카오맵 연동 결과 기준 자동 선택, 직접 변경 가능) */}
              <div className="space-y-1.5">
                <label className="flex items-center justify-between text-xs font-black text-gray-500">
                  <span>카테고리</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(targetDestination === "wishlist"
                    ? WISHLIST_CATEGORIES
                    : TRIP_CATEGORIES
                  ).map((cat) => {
                    const Icon = cat.icon;
                    const normalizedSelected =
                      targetDestination === "wishlist"
                        ? TRIP_TO_WISHLIST_CATEGORY[category] || category
                        : KAKAO_TO_TRIP_CATEGORY[category] || category;
                    const active = normalizedSelected === cat.id;
                    const style = CATEGORY_STYLES[cat.id];
                    const activeColor = CATEGORY_ACTIVE_COLORS[cat.id];
                    const focusStyle = CATEGORY_FOCUS_STYLES[cat.id];

                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 transition-all duration-200 outline-none ${
                          active
                            ? `${style} shadow-sm ring-2`
                            : `border-transparent bg-gray-50 opacity-60 hover:bg-gray-100 hover:opacity-100 focus:bg-white focus:opacity-100 focus:ring-2 ${focusStyle}`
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
              </div>

              {/* 주소 (읽기 전용) */}
              <Input
                label="주소"
                placeholder={
                  isSearchingKakao ? "주소를 확인하는 중..." : "주소 정보"
                }
                value={address}
                readOnly
                className="cursor-default bg-gray-100/70 font-bold text-gray-700 select-all focus:border-transparent focus:ring-0"
                leftIcon={<MapPin size={16} className="text-gray-400" />}
              />
            </div>

            {/* 저장 버튼 */}
            <div className="pt-2">
              <Button
                type="submit"
                variant="primary"
                disabled={
                  isSubmitting ||
                  isSearchingKakao ||
                  !placeName.trim() ||
                  !kakaoPlace ||
                  (targetDestination === "trip" && !selectedTripId)
                }
                icon={
                  isSubmitting ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <Check size={18} strokeWidth={3} />
                  )
                }
              >
                {targetDestination === "wishlist"
                  ? "가고 싶은 곳에 담기"
                  : targetDay === 0
                    ? "장소 보관함에 담기"
                    : `Day ${targetDay}에 담기`}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
