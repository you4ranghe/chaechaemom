/**
 * content-agent.ts — 인스타그램 콘텐츠 제안 에이전트 (Tool Use 버전)
 *
 * ═══════════════════════════════════════════════════════════════════
 * Tool Use 전체 흐름 (4단계)
 * ═══════════════════════════════════════════════════════════════════
 *
 * [1단계] 사용자 요청 → Claude에게 전달 (tools 정의 포함)
 *   - 사용자가 "육아" 같은 카테고리를 전달하면,
 *     우리 코드가 Claude에게 메시지와 함께 "이런 도구를 쓸 수 있어" 라는
 *     도구 정의(tool definition)를 같이 보냅니다.
 *   - Claude는 도구 목록을 보고, 필요하면 도구를 호출하겠다고 결정합니다.
 *
 * [2단계] Claude가 tool_use로 응답 → 우리 코드에서 도구 실행
 *   - Claude가 "get_trending_topics를 호출하겠다"라고 응답하면
 *     response.stop_reason이 "tool_use"가 됩니다.
 *   - response.content 안에 type: "tool_use" 블록이 포함되어 있고,
 *     여기에 도구 이름과 파라미터(input)가 들어 있습니다.
 *   - 우리 코드가 해당 도구를 직접 실행합니다.
 *
 * [3단계] 도구 실행 결과 → Claude에게 다시 전달
 *   - 도구 실행 결과를 tool_result 메시지로 Claude에게 돌려줍니다.
 *   - Claude는 이 결과를 읽고 최종 답변을 생성합니다.
 *
 * [4단계] Claude가 최종 답변 생성
 *   - Claude가 트렌딩 데이터를 반영해서 콘텐츠 제안을 완성합니다.
 *   - stop_reason이 "end_turn"이면 대화가 끝난 것입니다.
 *
 * ═══════════════════════════════════════════════════════════════════
 * Spring 패턴과의 비유
 * ═══════════════════════════════════════════════════════════════════
 *
 * 멀티 에이전트 구조에서 이 파일의 위치:
 *
 * ┌───────────────┐     ┌──────────────────┐     ┌─────────────────┐
 * │  route.ts      │ →   │  orchestrator.ts  │ →   │  이 파일          │
 * │  @Controller   │     │  Facade/Job       │     │  전문 @Service   │
 * │  HTTP 수신     │     │  Opus 4.6 판단    │     │  Sonnet 4.6 실행 │
 * └───────────────┘     └──────────────────┘     └─────────────────┘
 *                                                         │
 *                                                   ┌─────┴──────┐
 *                                                   │ trending-  │
 *                                                   │ topics.ts  │
 *                                                   │ @Repository│
 *                                                   └────────────┘
 *
 * - route.ts           = @RestController  → HTTP 요청 수신/응답 반환
 * - orchestrator.ts    = Facade/@Service  → 요청 분석, 에이전트 라우팅 (Opus)
 * - content-agent.ts   = 전문 @Service    → 콘텐츠 생성 비즈니스 로직 (Sonnet)
 * - trending-topics.ts = @Repository      → 데이터 소스에서 데이터 가져오기
 *
 * Tool Use 루프는 Spring의 "Saga 패턴"과 비슷합니다:
 *   1. 이 에이전트가 여러 단계를 순서대로 조율
 *   2. 각 단계에서 외부 서비스(Claude, 도구)를 호출하고 결과를 다음 단계로 전달
 *   3. 최종 결과를 조합해 반환
 *
 * 비용 최적화: 오케스트레이터(Opus)가 "콘텐츠 생성이 필요하다"고 이미 판단했으므로,
 * 이 에이전트는 판단 없이 Sonnet으로 실행만 합니다. (비용 40~50% 절감)
 *
 * ═══════════════════════════════════════════════════════════════════
 */

import Anthropic from "@anthropic-ai/sdk";
import {
  toolDefinition,
  executeTool,
  type TrendingTopicsInput,
} from "@/lib/tools/trending-topics";

// ──────────────────────────────────────────────
// 타입 정의
// ──────────────────────────────────────────────

/** 게시물 하나의 제안 결과 */
export interface ContentSuggestion {
  /** 게시물 주제 제목 */
  topic: string;
  /** 인스타그램 캡션 초안 */
  caption: string;
  /** 관련 해시태그 5개 (# 포함) */
  hashtags: string[];
}

/** generateContentSuggestions의 반환 타입 */
export interface ContentSuggestionsResult {
  /** 요청한 카테고리 */
  category: string;
  /** 제안 목록 (5개) */
  suggestions: ContentSuggestion[];
}

// ──────────────────────────────────────────────
// Anthropic 클라이언트 초기화
// ──────────────────────────────────────────────
// ANTHROPIC_API_KEY 환경 변수를 자동으로 읽어옵니다.
const anthropic = new Anthropic();

// ──────────────────────────────────────────────
// 도구 라우팅 — 도구 이름 → 실행 함수 매핑
// ──────────────────────────────────────────────
// Spring 비유: HandlerMapping이 URL을 컨트롤러에 매핑하듯,
// 여기서는 도구 이름을 실행 함수에 매핑합니다.
// 새 도구를 추가할 때 이 맵에 등록하면 됩니다.

const TOOL_REGISTRY: Record<string, (input: unknown) => string> = {
  get_trending_topics: (input) =>
    executeTool(input as TrendingTopicsInput),
};

// Claude에게 전달할 도구 정의 목록
// 새 도구를 추가하면 이 배열에도 추가합니다.
const tools: Anthropic.Tool[] = [toolDefinition];

// ──────────────────────────────────────────────
// Tool Use 루프를 포함한 에이전트 실행 함수 (최대 반복 횟수 제한)
// ──────────────────────────────────────────────
// Spring 비유: @Service 클래스의 핵심 메서드.
// 내부적으로 여러 외부 호출(Claude, 도구)을 오케스트레이션합니다.

/** 무한 루프 방지를 위한 최대 Tool Use 라운드트립 횟수 */
const MAX_TOOL_ROUNDS = 5;

/**
 * 주어진 카테고리에 맞는 인스타그램 게시물 5개를 제안합니다.
 * Claude가 트렌딩 주제 도구를 활용하여 최신 트렌드를 반영합니다.
 *
 * @param category - 콘텐츠 카테고리 (예: "육아", "요리", "여행")
 * @param userMessage - 사용자의 원본 요청 (오케스트레이터에서 전달, 추가 컨텍스트용)
 * @param additionalInstructions - 오케스트레이터가 전달한 추가 지시사항
 * @returns 5개의 주제·캡션·해시태그 묶음
 */
export async function generateContentSuggestions(
  category: string,
  userMessage?: string,
  additionalInstructions?: string
): Promise<ContentSuggestionsResult> {
  /**
   * ═════════════════════════════════════════════
   * [1단계] 사용자 요청 → Claude에게 전달 (tools 정의 포함)
   * ═════════════════════════════════════════════
   *
   * messages 배열에 사용자 메시지를 넣고,
   * tools 배열에 사용 가능한 도구 목록을 포함해 Claude를 호출합니다.
   *
   * Spring 비유: 컨트롤러가 서비스 메서드를 호출하면서
   * "이 작업에 사용할 수 있는 외부 API 목록"을 함께 전달하는 것과 같습니다.
   */

  const systemPrompt = `당신은 인스타그램 콘텐츠 전략 전문가입니다.
사용자가 요청한 카테고리에 맞는 인스타그램 게시물 아이디어를 제안해 주세요.

반드시 get_trending_topics 도구를 먼저 호출하여 현재 트렌딩 주제를 확인한 후,
그 결과를 반영해서 콘텐츠를 제안하세요.

최종 답변은 반드시 아래 JSON 형식으로만 응답하세요.
마크다운 코드 블록 없이 순수 JSON만 반환하세요.

{
  "suggestions": [
    {
      "topic": "게시물 주제 제목",
      "caption": "인스타그램 캡션 초안 (이모지 포함, 2~4문장)",
      "hashtags": ["#해시태그1", "#해시태그2", "#해시태그3", "#해시태그4", "#해시태그5"]
    }
  ]
}

규칙:
- suggestions 배열에는 정확히 5개의 항목이 있어야 합니다.
- 각 hashtags 배열에는 정확히 5개의 해시태그가 있어야 합니다.
- 해시태그는 반드시 # 기호로 시작해야 합니다.
- 캡션은 한국어로 작성하고 자연스럽고 따뜻한 톤을 유지하세요.
- 트렌딩 주제의 인기도를 참고하여 더 인기 있는 주제 위주로 제안하세요.`;

  // 사용자 메시지 조합 — 오케스트레이터가 전달한 컨텍스트를 포함
  let fullMessage = `"${category}" 카테고리의 인스타그램 게시물 주제 5개를 제안해 주세요.
현재 트렌딩 주제를 먼저 확인해 주세요.`;
  if (userMessage) {
    fullMessage += `\n\n사용자 원본 요청: ${userMessage}`;
  }
  if (additionalInstructions) {
    fullMessage += `\n\n추가 지시사항: ${additionalInstructions}`;
  }

  // 대화 메시지 누적 배열 — Tool Use 루프 동안 계속 추가됩니다.
  // Spring 비유: Saga 상태 머신의 context 객체
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: fullMessage },
  ];

  try {
    // ═════════════════════════════════════════════
    // Tool Use 루프 시작
    // ═════════════════════════════════════════════
    // Claude가 도구를 호출하는 한 계속 반복합니다.
    // stop_reason이 "end_turn"이 되면 루프를 종료합니다.
    //
    // Spring 비유: while 루프가 Saga의 상태 전이를 처리하는 것처럼,
    // 각 반복에서 Claude 호출 → 도구 실행 → 결과 전달을 반복합니다.

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      // Claude API 호출 — tools 파라미터로 도구 목록 전달
      const response = await anthropic.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 4096,
        system: systemPrompt,
        tools,
        messages,
      });

      /**
       * ═════════════════════════════════════════════
       * [4단계] Claude가 최종 답변을 생성한 경우 (stop_reason === "end_turn")
       * ═════════════════════════════════════════════
       *
       * Claude가 도구 호출 없이 텍스트로 최종 답변을 반환한 상황입니다.
       * 이 텍스트가 JSON 형식의 콘텐츠 제안이 됩니다.
       *
       * Spring 비유: Saga의 최종 상태에 도달하여 결과를 반환하는 것과 같습니다.
       */
      if (response.stop_reason === "end_turn") {
        // 응답에서 텍스트 블록 추출
        const textBlock = response.content.find(
          (block) => block.type === "text"
        );
        if (!textBlock || textBlock.type !== "text") {
          throw new Error("Claude가 텍스트 응답을 반환하지 않았습니다.");
        }

        // JSON 파싱
        let parsed: { suggestions: ContentSuggestion[] };
        try {
          parsed = JSON.parse(textBlock.text);
        } catch {
          throw new Error(
            `Claude 응답을 JSON으로 파싱할 수 없습니다: ${textBlock.text.slice(0, 200)}`
          );
        }

        // 응답 구조 검증
        if (
          !Array.isArray(parsed.suggestions) ||
          parsed.suggestions.length === 0
        ) {
          throw new Error("응답에 유효한 suggestions 배열이 없습니다.");
        }

        return { category, suggestions: parsed.suggestions };
      }

      /**
       * ═════════════════════════════════════════════
       * [2단계] Claude가 tool_use로 응답한 경우
       * ═════════════════════════════════════════════
       *
       * response.content에서 type이 "tool_use"인 블록을 찾아
       * 해당 도구를 실행합니다.
       *
       * Spring 비유:
       *   - Claude의 tool_use 응답 = FeignClient가 "이 API를 호출해줘"라고 요청
       *   - TOOL_REGISTRY에서 함수를 찾아 실행 = HandlerMapping → 핸들러 실행
       */

      // Claude 응답 전체를 assistant 메시지로 누적
      // (tool_use 블록을 포함해야 다음 호출에서 문맥이 유지됩니다)
      messages.push({ role: "assistant", content: response.content });

      // 모든 tool_use 블록을 찾아 실행
      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
      );

      if (toolUseBlocks.length === 0) {
        // tool_use도 end_turn도 아닌 예외 상황 — 안전하게 종료
        throw new Error(
          `예상치 못한 stop_reason: ${response.stop_reason}`
        );
      }

      /**
       * ═════════════════════════════════════════════
       * [3단계] 도구 실행 결과 → Claude에게 다시 전달
       * ═════════════════════════════════════════════
       *
       * 각 tool_use 블록에 대해:
       *   1. TOOL_REGISTRY에서 실행 함수를 찾고
       *   2. input을 전달해 실행하고
       *   3. 결과를 tool_result 메시지로 Claude에게 돌려줍니다.
       *
       * Spring 비유:
       *   - 외부 API 응답을 받아서 다음 서비스 메서드에 전달하는 것과 동일
       *   - 여러 도구를 병렬 호출하는 경우는 CompletableFuture.allOf()와 유사
       */

      const toolResults: Anthropic.ToolResultBlockParam[] = toolUseBlocks.map(
        (block) => {
          const handler = TOOL_REGISTRY[block.name];

          if (!handler) {
            // 등록되지 않은 도구 — 에러를 Claude에게 알려줌
            return {
              type: "tool_result" as const,
              tool_use_id: block.id,
              content: JSON.stringify({
                error: `알 수 없는 도구: ${block.name}`,
              }),
              is_error: true,
            };
          }

          try {
            const result = handler(block.input);
            return {
              type: "tool_result" as const,
              tool_use_id: block.id,
              content: result,
            };
          } catch (err) {
            // 도구 실행 실패 — Claude가 대안을 찾을 수 있도록 에러 전달
            return {
              type: "tool_result" as const,
              tool_use_id: block.id,
              content: JSON.stringify({
                error:
                  err instanceof Error
                    ? err.message
                    : "도구 실행 중 오류 발생",
              }),
              is_error: true,
            };
          }
        }
      );

      // tool_result를 user 메시지로 추가 → 다음 루프에서 Claude에게 전달됨
      messages.push({ role: "user", content: toolResults });

      // 루프 계속 → Claude가 결과를 보고 최종 답변 또는 추가 도구 호출을 결정
    }

    // MAX_TOOL_ROUNDS 초과 시 안전 종료
    throw new Error(
      `도구 호출이 ${MAX_TOOL_ROUNDS}회를 초과했습니다. 무한 루프 방지를 위해 중단합니다.`
    );
  } catch (error) {
    // ──────────────────────────────────────────────
    // Anthropic SDK 타입별 에러 처리
    // ──────────────────────────────────────────────
    // Spring 비유: @ExceptionHandler에서 예외 타입별로 HTTP 상태코드를 분기하는 것과 동일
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
