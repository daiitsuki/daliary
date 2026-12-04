import { SharedIncomingData } from "../types";

export interface ParsedPlaceShare {
  placeName: string;
  address: string;
  url: string;
  memo: string;
  category: string;
  hasFiles: boolean;
  files?: File[];
}

const URL_REGEX = /(https?:\/\/[^\s]+)/gi;
const APP_PREFIX_REGEX = /^\[(카카오맵|네이버\s*지도|구글\s*지도|지도|Tmap|티맵|공유)\]\s*/i;

/**
 * 텍스트 내용에서 적절한 카테고리를 추론합니다.
 */
function inferCategory(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("카페") || lower.includes("커피") || lower.includes("디저트") || lower.includes("베이커리")) {
    return "cafe";
  }
  if (lower.includes("식당") || lower.includes("맛집") || lower.includes("밥") || lower.includes("고기") || lower.includes("스시") || lower.includes("피자") || lower.includes("파스타")) {
    return "restaurant";
  }
  if (lower.includes("호텔") || lower.includes("펜션") || lower.includes("숙소") || lower.includes("리조트") || lower.includes("게스트하우스") || lower.includes("모텔")) {
    return "accommodation";
  }
  if (lower.includes("박물관") || lower.includes("미술관") || lower.includes("테마파크") || lower.includes("공원") || lower.includes("전시") || lower.includes("체험") || lower.includes("투어")) {
    return "activity";
  }
  if (lower.includes("역") || lower.includes("공항") || lower.includes("터미널") || lower.includes("정류장") || lower.includes("렌터카")) {
    return "transport";
  }
  return "restaurant";
}

/**
 * 외부 앱에서 전달된 공유 데이터(GET query 또는 향후 POST data)를 정제 및 파싱합니다.
 */
export function parseSharedIncomingData(data: SharedIncomingData): ParsedPlaceShare {
  let rawTitle = (data.title || "").trim();
  let rawText = (data.text || "").trim();
  let rawUrl = (data.url || "").trim();

  // 1. URL 추출 (url 파라미터가 없으면 text에서 추출)
  if (!rawUrl && rawText) {
    const matchedUrls = rawText.match(URL_REGEX);
    if (matchedUrls && matchedUrls.length > 0) {
      rawUrl = matchedUrls[0];
      rawText = rawText.replace(rawUrl, "").trim();
    }
  }

  // title이 순수 URL인 경우 url로 이동
  if (rawTitle.match(/^https?:\/\//i) && !rawUrl) {
    rawUrl = rawTitle;
    rawTitle = "";
  }

  // 2. 앱 전용 접두어 정리 (예: "[네이버 지도] 식당이름" -> "식당이름")
  rawTitle = rawTitle.replace(APP_PREFIX_REGEX, "").trim();
  rawText = rawText.replace(APP_PREFIX_REGEX, "").trim();

  // 3. 장소명 및 주소/메모 분리
  let placeName = "";
  let address = "";
  const memoLines: string[] = [];

  const textLines = rawText.split("\n").map((line) => line.trim()).filter(Boolean);

  if (rawTitle && !["카카오맵", "네이버 지도", "구글 지도", "공유"].includes(rawTitle)) {
    placeName = rawTitle;
    if (textLines.length > 0) {
      // 텍스트 첫 줄이 주소 형태인지 확인 (시/도/구/군/로/길 포함)
      if (/(시|도|구|군|로|길)\s/.test(textLines[0])) {
        address = textLines[0];
        memoLines.push(...textLines.slice(1));
      } else {
        memoLines.push(...textLines);
      }
    }
  } else if (textLines.length > 0) {
    // title이 마땅치 않으면 텍스트의 첫 줄을 장소명으로 활용
    placeName = textLines[0];
    if (textLines.length > 1) {
      if (/(시|도|구|군|로|길)\s/.test(textLines[1])) {
        address = textLines[1];
        memoLines.push(...textLines.slice(2));
      } else {
        memoLines.push(...textLines.slice(1));
      }
    }
  }

  // URL이 있으면 메모 하단에 링크 표기
  if (rawUrl) {
    memoLines.push(`링크: ${rawUrl}`);
  }

  const category = inferCategory(`${placeName} ${rawText}`);

  return {
    placeName,
    address,
    url: rawUrl,
    memo: memoLines.join("\n"),
    category,
    hasFiles: !!(data.files && data.files.length > 0),
    files: data.files,
  };
}
