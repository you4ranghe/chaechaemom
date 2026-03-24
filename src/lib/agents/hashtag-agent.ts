/**
 * hashtag-agent.ts — 해시태그 분석/추천 전문 에이전트
 *
 * ═══════════════════════════════════════════════════════════════════
 * 역할
 * ═══════════════════════════════════════════════════════════════════
 *
 * 특정 카테고리/주제에 대한 인스타그램 해시태그 전략을 분석하고,
 * 최적의 해시태그 조합을 추천합니다.
 *
 * - 인기(대형) 해시태그: 노출 극대화용 (게시물 100만+ 개)
 * - 중형 해시태그: 탐색탭 노출 가능 (게시물 10만~100만 개)
 * - 니치(소형) 해시태그: 타겟 커뮤니티 (게시물 1만~10만 개)
 *
 * ═══════════════════════════════════════════════════════════════════
 * Spring 비유
 * ═══════════════════════════════════════════════════════════════════
 *
 * Spring Batch의 개별 Step, 또는 마이크로서비스 아키텍처의 전문 서비스.
 * content-agent가 "콘텐츠 생성 서비스"라면,
 * 이 파일은 "해시태그 분석 서비스"입니다.
 *
 * 오케스트레이터(orchestrator.ts)가 Spring Batch의 Job이라면,
 * 이 에이전트는 Job 안의 하나의 Step입니다.
 * Job이 어떤 Step을 실행할지 결정하면, Step이 자기 전문 분야를 처리합니다.
 *
 * ═══════════════════════════════════════════════════════════════════
 * 비용 최적화
 * ═══════════════════════════════════════════════════════════════════
 *
 * 이 에이전트는 Sonnet 4.6을 사용합니다.
 * 오케스트레이터(Opus)가 "해시태그 분석이 필요하다"는 판단을 이미 내렸으므로,
 * 여기서는 판단 없이 실행만 하면 됩니다.
 *
 *   Opus  → 짧은 판단 (적은 토큰, 높은 정확도) = 비싸지만 소량
 *   Sonnet → 긴 실행 (많은 토큰, 충분한 품질) = 저렴하고 대량
 *
 * 결과적으로 전체 비용이 "Opus로 전부 처리"하는 것 대비 40~50% 절감됩니다.
 *
 * ═══════════════════════════════════════════════════════════════════
 */

import Anthropic from "@anthropic-ai/sdk";

// ──────────────────────────────────────────────
// 타입 정의
// ──────────────────────────────────────────────

/** 해시태그 하나의 분석 결과 */
export interface HashtagRecommendation {
  /** 해시태그 (# 포함) */
  tag: string;
  /** 규모 분류 */
  tier: "large" | "medium" | "niche";
  /** 예상 게시물 수 (문자열, 예: "150만") */
  estimatedPosts: string;
  /** 추천 이유 */
  reason: string;
}

/** 해시태그 분석 전체 결과 */
export interface HashtagAnalysisResult {
  /** 분석 대상 카테고리 */
  category: string;
  /** 전략 요약 (1~2문장) */
  strategy: string;
  /** 추천 해시태그 목록 (대형 + 중형 + 니치 혼합, 15개) */
  recommendations: HashtagRecommendation[];
  /** 사용 팁 */
  tips: string[];
}

// ──────────────────────────────────────────────
// Anthropic 클라이언트 초기화
// ──────────────────────────────────────────────
const anthropic = new Anthropic();

// ──────────────────────────────────────────────
// 해시태그 분석 함수
// ──────────────────────────────────────────────
// Spring 비유: @Service 메서드.
// 오케스트레이터(Job)가 이 Step을 실행하면,
// Sonnet 4.6이 해시태그 분석을 수행합니다.

/**
 * 주어진 카테고리에 대한 인스타그램 해시태그 전략을 분석합니다.
 *
 * @param category - 분석 대상 카테고리 (예: "육아", "요리")
 * @param userMessage - 사용자의 원본 요청 (추가 컨텍스트용)
 * @param additionalInstructions - 오케스트레이터가 전달한 추가 지시사항
 * @returns 해시태그 전략 + 15개 추천 해시태그 + 사용 팁
 */
export async function analyzeHashtags(
  category: string,
  userMessage: string,
  additionalInstructions?: string
): Promise<HashtagAnalysisResult> {
  const systemPrompt = `당신은 인스타그램 해시태그 전략 전문가입니다.
주어진 카테고리에 대해 최적의 해시태그 조합을 분석하고 추천해 주세요.

반드시 아래 JSON 형식으로만 응답하세요. 마크다운 코드 블록 없이 순수 JSON만 반환하세요.

{
  "strategy": "이 카테고리에 대한 해시태그 전략 요약 (1~2문장)",
  "recommendations": [
    {
      "tag": "#해시태그",
      "tier": "large | medium | niche",
      "estimatedPosts": "예상 게시물 수 (예: 150만)",
      "reason": "이 해시태그를 추천하는 이유 (1문장)"
    }
  ],
  "tips": [
    "해시태그 사용 팁 1",
    "해시태그 사용 팁 2",
    "해시태그 사용 팁 3"
  ]
}

규칙:
- recommendations에는 정확히 15개의 해시태그를 포함하세요.
  - large(대형): 5개 — 게시물 100만 이상, 노출 극대화용
  - medium(중형): 5개 — 게시물 10만~100만, 탐색탭 노출 가능
  - niche(니치): 5개 — 게시물 1만~10만, 타겟 커뮤니티
- 해시태그는 반드시 # 기호로 시작하세요.
- 한국어 해시태그와 영어 해시태그를 적절히 섞어 주세요.
- tips는 정확히 3개의 실용적인 해시태그 사용 팁을 포함하세요.
- 모든 텍스트는 한국어로 작성하세요.`;

  // 추가 지시사항이 있으면 사용자 메시지에 포함
  let fullMessage = `"${category}" 카테고리의 인스타그램 해시태그를 분석하고 추천해 주세요.`;
  if (userMessage) {
    fullMessage += `\n\n사용자 원본 요청: ${userMessage}`;
  }
  if (additionalInstructions) {
    fullMessage += `\n\n추가 지시사항: ${additionalInstructions}`;
  }

  try {
    // ──────────────────────────────────────────────
    // Sonnet 4.6 호출 — "실행" 담당
    // ──────────────────────────────────────────────
    // 비용 최적화: 긴 분석 결과를 생성하는 작업이므로
    // Opus 대비 40% 저렴한 Sonnet이 적합합니다.
    // 해시태그 추천에는 Sonnet 수준의 지능이면 충분합니다.

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: "user", content: fullMessage }],
    });

    // 응답에서 텍스트 블록 추출
    const textBlock = response.content.find((block) => block.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new Error("해시태그 에이전트가 텍스트 응답을 반환하지 않았습니다.");
    }

    // JSON 파싱
    let parsed: Omit<HashtagAnalysisResult, "category">;
    try {
      parsed = JSON.parse(textBlock.text);
    } catch {
      throw new Error(
        `해시태그 에이전트 응답을 JSON으로 파싱할 수 없습니다: ${textBlock.text.slice(0, 200)}`
      );
    }

    // 응답 구조 검증
    if (
      !Array.isArray(parsed.recommendations) ||
      parsed.recommendations.length === 0
    ) {
      throw new Error("응답에 유효한 recommendations 배열이 없습니다.");
    }

    return {
      category,
      strategy: parsed.strategy,
      recommendations: parsed.recommendations,
      tips: parsed.tips ?? [],
    };
  } catch (error) {
    // Anthropic SDK 타입별 에러 처리
    if (error instanceof Anthropic.AuthenticationError) {
      throw new Error(
        "Anthropic API 키가 유효하지 않습니다. ANTHROPIC_API_KEY 환경 변수를 확인하세요."
      );
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new Error(
        "Anthropic API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요."
      );
    }
    if (error instanceof Anthropic.APIError) {
      throw new Error(
        `Anthropic API 오류 (${error.status}): ${error.message}`
      );
    }
    throw error;
  }
}
