/**
 * orchestrator.ts — 멀티 에이전트 오케스트레이터
 *
 * ═══════════════════════════════════════════════════════════════════
 * 아키텍처 개요 — Orchestrator 패턴
 * ═══════════════════════════════════════════════════════════════════
 *
 * 이 파일은 "지휘자(Orchestrator)" 역할을 합니다.
 * 사용자의 요청을 분석하고, 어떤 전문 에이전트(서브 에이전트)에게
 * 작업을 맡길지 판단합니다. 판단만 하고, 실제 실행은 하지 않습니다.
 *
 * ═══════════════════════════════════════════════════════════════════
 * Spring 패턴 비유
 * ═══════════════════════════════════════════════════════════════════
 *
 * ┌──────────────────────────────────────────────────────────────┐
 * │                    Spring 아키텍처 비유                        │
 * ├──────────────────┬───────────────────────────────────────────┤
 * │  이 프로젝트       │  Spring 대응                              │
 * ├──────────────────┼───────────────────────────────────────────┤
 * │  route.ts        │  @RestController                          │
 * │                  │  HTTP 요청을 받고 응답을 반환               │
 * ├──────────────────┼───────────────────────────────────────────┤
 * │  orchestrator.ts │  @Service Facade / Spring Batch Job       │
 * │  (이 파일)        │  여러 Step 중 어떤 것을 실행할지 결정       │
 * │                  │  또는 Spring Cloud Gateway의 라우팅 로직   │
 * ├──────────────────┼───────────────────────────────────────────┤
 * │  content-agent   │  @Service (전문 Step / 개별 서비스)         │
 * │  hashtag-agent   │  각자 전문 영역의 비즈니스 로직 실행         │
 * │  schedule-agent  │  (향후 추가 예정)                           │
 * └──────────────────┴───────────────────────────────────────────┘
 *
 * ═══════════════════════════════════════════════════════════════════
 * 비용 최적화 전략 — "판단은 비싸게, 실행은 저렴하게"
 * ═══════════════════════════════════════════════════════════════════
 *
 * Claude 모델 간에는 가격/성능 차이가 큽니다:
 *
 *   ┌─────────────────┬──────────────┬──────────────┬──────────────┐
 *   │  모델             │  입력 $/1M   │  출력 $/1M   │  역할         │
 *   ├─────────────────┼──────────────┼──────────────┼──────────────┤
 *   │  Opus 4.6        │  $5.00       │  $25.00      │  판단/라우팅   │
 *   │  Sonnet 4.6      │  $3.00       │  $15.00      │  실제 실행     │
 *   └─────────────────┴──────────────┴──────────────┴──────────────┘
 *
 * 전략:
 *   1. 오케스트레이터(Opus)는 짧은 프롬프트 + 짧은 JSON 응답만 처리
 *      → 토큰 사용량이 적어 비용이 최소화됨
 *   2. 서브 에이전트(Sonnet)가 긴 콘텐츠 생성/분석을 담당
 *      → 대량의 토큰을 더 저렴한 모델로 처리
 *   3. 결과: Opus의 뛰어난 판단력 + Sonnet의 가성비 = 최적의 비용 대비 품질
 *
 * Spring 비유: API Gateway(Opus)가 요청을 라우팅하고,
 *            마이크로서비스(Sonnet)가 실제 비즈니스 로직을 처리하는 것과 동일.
 *            Gateway에 고사양 서버, 워커에 가성비 서버를 배치하는 전략.
 *
 * ═══════════════════════════════════════════════════════════════════
 */

import Anthropic from "@anthropic-ai/sdk";

// ──────────────────────────────────────────────
// 타입 정의
// ──────────────────────────────────────────────

/** 오케스트레이터가 선택할 수 있는 서브 에이전트 종류 */
export type AgentType = "content" | "hashtag" | "schedule";

/** 오케스트레이터의 판단 결과 — 어떤 에이전트에게 어떤 파라미터로 작업을 맡길지 */
export interface OrchestratorDecision {
  /** 선택된 서브 에이전트 */
  agent: AgentType;
  /** 서브 에이전트에게 전달할 파라미터 */
  params: {
    /** 콘텐츠 카테고리 (예: "육아", "요리") */
    category: string;
    /** 사용자의 원본 요청 메시지 (컨텍스트 전달용) */
    userMessage: string;
    /** 추가 지시사항 (선택적) */
    additionalInstructions?: string;
  };
  /** 오케스트레이터의 판단 이유 (디버깅/로깅용) */
  reasoning: string;
}

// ──────────────────────────────────────────────
// Anthropic 클라이언트 초기화
// ──────────────────────────────────────────────
const anthropic = new Anthropic();

// ──────────────────────────────────────────────
// 오케스트레이터 핵심 함수
// ──────────────────────────────────────────────
// Spring 비유: @Service Facade 패턴.
// 복잡한 서브시스템(여러 에이전트)에 대한 단일 진입점을 제공합니다.
// Spring Batch의 JobLauncher가 어떤 Step을 실행할지 결정하는 것과 유사합니다.

/**
 * 사용자의 요청을 분석하여 적절한 서브 에이전트를 선택합니다.
 *
 * Opus 4.6 모델을 사용합니다 — 짧은 입력/출력으로 판단만 수행하기 때문에
 * 비싼 모델이지만 실제 비용은 매우 낮습니다.
 *
 * @param userMessage - 사용자의 자연어 요청
 * @returns 어떤 에이전트에게 어떤 파라미터로 작업을 맡길지에 대한 판단 결과
 */
export async function routeRequest(
  userMessage: string
): Promise<OrchestratorDecision> {
  // ──────────────────────────────────────────────
  // 시스템 프롬프트: 오케스트레이터의 역할과 판단 기준을 정의
  // ──────────────────────────────────────────────
  // Spring 비유: application.yml에 라우팅 규칙을 정의하는 것과 유사.
  // 어떤 조건에서 어떤 서비스로 라우팅할지를 명시합니다.

  const systemPrompt = `당신은 인스타그램 마케팅 플랫폼의 요청 라우터(Orchestrator)입니다.
사용자의 요청을 분석하여, 어떤 전문 에이전트에게 작업을 맡길지 판단하세요.

사용 가능한 에이전트:
1. "content" — 콘텐츠 제안 에이전트
   - 인스타그램 게시물 주제, 캡션 초안, 관련 해시태그 생성
   - 예: "육아 관련 게시물 아이디어 줘", "여행 콘텐츠 제안해줘"

2. "hashtag" — 해시태그 분석/추천 에이전트
   - 특정 주제에 대한 해시태그 전략 분석, 최적 해시태그 조합 추천
   - 도달률/참여율 높은 해시태그 분석
   - 예: "육아 해시태그 추천해줘", "#육아스타그램 관련 태그 분석"

3. "schedule" — 게시 스케줄 에이전트 (아직 미구현, 선택 시 안내 메시지 반환)
   - 최적 게시 시간 추천, 주간/월간 콘텐츠 캘린더 생성
   - 예: "이번 주 게시 스케줄 잡아줘", "최적 업로드 시간 알려줘"

판단 규칙:
- 게시물 아이디어, 주제, 캡션 관련 → "content"
- 해시태그 추천, 분석, 전략 관련 → "hashtag"
- 게시 시간, 스케줄, 캘린더 관련 → "schedule"
- 애매한 경우, 일반적인 콘텐츠 요청 → "content" (기본값)

반드시 아래 JSON 형식으로만 응답하세요. 마크다운 코드 블록 없이 순수 JSON만 반환하세요.
{
  "agent": "content" | "hashtag" | "schedule",
  "params": {
    "category": "추출한 카테고리",
    "userMessage": "사용자 원본 메시지",
    "additionalInstructions": "추가 지시사항 (있을 경우)"
  },
  "reasoning": "이 에이전트를 선택한 이유 (한국어, 1문장)"
}`;

  try {
    // ──────────────────────────────────────────────
    // Opus 4.6 호출 — "판단"만 수행
    // ──────────────────────────────────────────────
    // 비용 최적화 포인트:
    //   - max_tokens를 512로 제한 → JSON 판단 결과만 반환하므로 충분
    //   - 시스템 프롬프트 + 사용자 메시지 = 약 500토큰 내외
    //   - 출력도 약 100~200토큰 → Opus라도 1회 호출 비용이 매우 낮음
    //
    // Spring 비유: Gateway 필터가 요청 헤더만 읽고 라우팅을 결정하듯,
    // 오케스트레이터는 짧은 텍스트만 분석하고 즉시 판단을 내립니다.

    const response = await anthropic.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 512,
      system: systemPrompt,
      messages: [{ role: "user", content: userMessage }],
    });

    // 응답에서 텍스트 블록 추출
    const textBlock = response.content.find((block) => block.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new Error("오케스트레이터가 텍스트 응답을 반환하지 않았습니다.");
    }

    // JSON 파싱
    let decision: OrchestratorDecision;
    try {
      decision = JSON.parse(textBlock.text);
    } catch {
      throw new Error(
        `오케스트레이터 응답을 JSON으로 파싱할 수 없습니다: ${textBlock.text.slice(0, 200)}`
      );
    }

    // 에이전트 타입 검증 — 허용된 값인지 확인
    const validAgents: AgentType[] = ["content", "hashtag", "schedule"];
    if (!validAgents.includes(decision.agent)) {
      // 잘못된 에이전트가 선택되면 기본값(content)으로 폴백
      // Spring 비유: default route / fallback handler
      console.warn(
        `[Orchestrator] 알 수 없는 에이전트 "${decision.agent}" → "content"로 폴백`
      );
      decision.agent = "content";
    }

    // userMessage가 빠져있으면 원본 메시지로 채움
    if (!decision.params.userMessage) {
      decision.params.userMessage = userMessage;
    }

    // category가 빠져있으면 userMessage에서 추출 시도
    if (!decision.params.category) {
      decision.params.category = userMessage;
    }

    console.log(
      `[Orchestrator] 판단 완료: agent="${decision.agent}", reason="${decision.reasoning}"`
    );

    return decision;
  } catch (error) {
    // ──────────────────────────────────────────────
    // 에러 처리 — 오케스트레이터 실패 시 기본 에이전트로 폴백
    // ──────────────────────────────────────────────
    // Spring 비유: CircuitBreaker / Fallback 패턴.
    // Gateway가 다운되어도 기본 서비스로 요청을 전달합니다.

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
