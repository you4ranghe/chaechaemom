/**
 * trending-topics.ts — get_trending_topics 도구(Tool) 정의
 *
 * ═══════════════════════════════════════════════════════════
 * 이 파일의 역할 (Spring 비유)
 * ═══════════════════════════════════════════════════════════
 *
 * Spring에서 @Service 클래스가 외부 API를 호출해 데이터를 가져오는 것처럼,
 * 이 파일은 Claude가 "트렌딩 주제 데이터가 필요해"라고 요청했을 때
 * 실제로 실행되는 서비스 함수입니다.
 *
 * Spring 비유:
 *   - toolDefinition  → Swagger/OpenAPI의 operation 스펙 (메서드 시그니처)
 *   - executeTool()   → @Service 메서드 구현체
 *   - 반환값           → DTO (Data Transfer Object)
 *
 * 현재는 목업 데이터를 반환하며,
 * 향후 실제 트렌드 API(예: Google Trends, 네이버 데이터랩)로 교체할 수 있습니다.
 * ═══════════════════════════════════════════════════════════
 */

import type Anthropic from "@anthropic-ai/sdk";

// ──────────────────────────────────────────────
// 타입 정의
// ──────────────────────────────────────────────

/** 도구 실행 결과 — 트렌딩 주제 하나 */
export interface TrendingTopic {
  /** 트렌딩 주제 이름 */
  title: string;
  /** 인기도 점수 (0~100) */
  popularity: number;
  /** 주제에 대한 짧은 설명 */
  description: string;
}

/** executeTool이 받는 파라미터 */
export interface TrendingTopicsInput {
  category: string;
  count: number;
}

// ──────────────────────────────────────────────
// 도구 정의 — Claude에게 "이런 도구를 쓸 수 있어"라고 알려주는 스펙
// ──────────────────────────────────────────────
// Spring 비유: @Operation 어노테이션이 붙은 컨트롤러 메서드의 Swagger 스펙
// Claude는 이 정의를 보고 "이 도구를 호출하겠다"고 판단합니다.

export const toolDefinition: Anthropic.Tool = {
  name: "get_trending_topics",
  description:
    "특정 카테고리의 현재 트렌딩 주제(인기 키워드)를 가져옵니다. " +
    "인스타그램 콘텐츠 기획 시 최신 트렌드를 반영하기 위해 사용합니다.",
  input_schema: {
    type: "object" as const,
    properties: {
      category: {
        type: "string",
        description:
          '조회할 카테고리 (예: "육아", "요리", "여행", "운동", "패션")',
      },
      count: {
        type: "number",
        description: "가져올 트렌딩 주제 수 (1~10, 기본값 5)",
      },
    },
    required: ["category"],
  },
};

// ──────────────────────────────────────────────
// 카테고리별 목업 데이터
// ──────────────────────────────────────────────
// 향후 실제 API 연동 시 이 부분만 교체하면 됩니다.

const MOCK_DATA: Record<string, TrendingTopic[]> = {
  육아: [
    { title: "수면교육 타이밍", popularity: 95, description: "신생아~돌 전후 수면교육 시작 시기와 방법에 대한 관심 급증" },
    { title: "이유식 BLW", popularity: 88, description: "아기 주도 이유식(Baby-Led Weaning) 트렌드 지속" },
    { title: "육아번아웃 극복", popularity: 82, description: "부모 멘탈케어와 번아웃 예방 콘텐츠 수요 증가" },
    { title: "유아 감각놀이", popularity: 79, description: "집에서 하는 오감 자극 놀이 아이디어" },
    { title: "공동육아 팁", popularity: 75, description: "부부 공동육아, 역할 분담에 대한 솔직한 이야기" },
    { title: "어린이집 적응기", popularity: 72, description: "첫 어린이집 적응 과정과 부모 마음 다루기" },
    { title: "아이 독서습관", popularity: 68, description: "유아기 독서 습관 만들기, 추천 그림책 큐레이션" },
    { title: "육아 꿀템 리뷰", popularity: 65, description: "실사용 후기 기반 육아용품 추천" },
    { title: "소아과 방문 가이드", popularity: 62, description: "예방접종 스케줄과 자주 묻는 증상 대처법" },
    { title: "아빠 육아 일기", popularity: 58, description: "아빠 시점의 육아 경험담이 MZ 세대에게 인기" },
  ],
  요리: [
    { title: "15분 한 끼 레시피", popularity: 92, description: "바쁜 직장인을 위한 초스피드 요리" },
    { title: "에어프라이어 활용법", popularity: 87, description: "에어프라이어 하나로 만드는 다양한 요리" },
    { title: "건강 도시락", popularity: 83, description: "직장인·학생 도시락 싸기 트렌드" },
    { title: "비건 한식", popularity: 78, description: "채식 기반 한국 전통 요리 재해석" },
    { title: "홈카페 디저트", popularity: 74, description: "집에서 만드는 카페 수준 디저트" },
    { title: "발효음식 만들기", popularity: 70, description: "김치, 된장 등 전통 발효식품 직접 담그기" },
    { title: "냉장고 파먹기", popularity: 66, description: "남은 재료 활용 제로웨이스트 요리" },
    { title: "아이 간식 만들기", popularity: 63, description: "설탕 줄인 건강한 아이 간식 레시피" },
    { title: "캠핑 요리", popularity: 60, description: "아웃도어에서 간편하게 만드는 캠핑 밀" },
    { title: "세계 음식 도전", popularity: 56, description: "집에서 따라하는 세계 각국 음식 레시피" },
  ],
  여행: [
    { title: "아이와 국내여행", popularity: 93, description: "아이 동반 가족 여행지 추천" },
    { title: "감성 카페 투어", popularity: 86, description: "지역별 인생 카페 탐방기" },
    { title: "제주도 한 달 살기", popularity: 81, description: "워케이션·장기 체류 제주 생활기" },
    { title: "캠핑 초보 가이드", popularity: 77, description: "캠핑 입문자를 위한 장비·장소 추천" },
    { title: "당일치기 근교 여행", popularity: 73, description: "서울 근교 반나절 코스" },
    { title: "일본 소도시 여행", popularity: 69, description: "도쿄·오사카 외 숨은 소도시 탐방" },
    { title: "숙소 리뷰 시리즈", popularity: 65, description: "실제 숙박 기반 솔직 후기" },
    { title: "KTX 여행 코스", popularity: 61, description: "기차로 떠나는 가성비 여행" },
    { title: "사진 명소 투어", popularity: 58, description: "인스타 감성 사진 명소 모음" },
    { title: "해외 자유여행 팁", popularity: 54, description: "항공권·숙소·일정 짜기 실전 가이드" },
  ],
};

// ──────────────────────────────────────────────
// 도구 실행 함수
// ──────────────────────────────────────────────
// Spring 비유: @Service 클래스의 메서드 구현
// Claude가 tool_use 블록으로 이 도구를 호출하면,
// content-agent가 이 함수를 실행하고 결과를 Claude에게 돌려줍니다.

/**
 * get_trending_topics 도구를 실행합니다.
 *
 * @param input - Claude가 전달한 파라미터 (category, count)
 * @returns 트렌딩 주제 배열 (JSON 문자열)
 */
export function executeTool(input: TrendingTopicsInput): string {
  const { category, count = 5 } = input;

  // 요청된 카테고리의 목업 데이터를 찾거나, 없으면 범용 데이터 생성
  const topics = MOCK_DATA[category];

  if (topics) {
    // count 만큼 잘라서 반환
    const sliced = topics.slice(0, Math.min(count, 10));
    return JSON.stringify({
      category,
      trending_topics: sliced,
      source: "mock_data",
      fetched_at: new Date().toISOString(),
    });
  }

  // 목업에 없는 카테고리 → 범용 주제 생성
  const generic: TrendingTopic[] = Array.from({ length: Math.min(count, 10) }, (_, i) => ({
    title: `${category} 트렌드 #${i + 1}`,
    popularity: 90 - i * 5,
    description: `${category} 분야에서 최근 주목받는 주제입니다.`,
  }));

  return JSON.stringify({
    category,
    trending_topics: generic,
    source: "generated_fallback",
    fetched_at: new Date().toISOString(),
  });
}
