/**
 * route.ts — POST /api/agent
 *
 * ═══════════════════════════════════════════════════════════════════
 * 멀티 에이전트 API 엔드포인트 (오케스트레이터 패턴)
 * ═══════════════════════════════════════════════════════════════════
 *
 * 요청 흐름:
 *   1. 클라이언트가 자연어 메시지를 전송
 *   2. 오케스트레이터(Opus)가 메시지를 분석하여 적절한 에이전트 선택
 *   3. 선택된 서브 에이전트(Sonnet)가 실제 작업 수행
 *   4. 결과를 클라이언트에 반환
 *
 * Spring 비유:
 *   이 파일 = @RestController
 *   - HTTP 요청을 받고, Facade Service(오케스트레이터)에 위임
 *   - 오케스트레이터가 반환한 결과를 HTTP 응답으로 변환
 *   - 에러를 적절한 HTTP 상태 코드로 매핑 (@ExceptionHandler 역할)
 *
 * 요청 예시:
 *   POST /api/agent
 *   { "message": "육아 관련 게시물 아이디어 줘" }
 *   → 오케스트레이터 → content-agent → 콘텐츠 제안 반환
 *
 *   POST /api/agent
 *   { "message": "육아 해시태그 추천해줘" }
 *   → 오케스트레이터 → hashtag-agent → 해시태그 분석 반환
 *
 * ═══════════════════════════════════════════════════════════════════
 */

import { NextRequest } from "next/server";
import { routeRequest } from "@/lib/agents/orchestrator";
import { generateContentSuggestions } from "@/lib/agents/content-agent";
import { analyzeHashtags } from "@/lib/agents/hashtag-agent";

// ──────────────────────────────────────────────
// POST 핸들러
// ──────────────────────────────────────────────
// Spring 비유: @PostMapping("/api/agent")

export async function POST(request: NextRequest) {
  // ──────────────────────────────────────────────
  // 1. 요청 본문 파싱 및 검증
  // ──────────────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "요청 본문을 JSON으로 파싱할 수 없습니다." },
      { status: 400 }
    );
  }

  // message 필드 검증 (자연어 메시지)
  // 기존 category 필드도 하위 호환성을 위해 지원
  const raw = body as Record<string, unknown>;
  const message =
    typeof raw.message === "string"
      ? raw.message.trim()
      : typeof raw.category === "string"
        ? raw.category.trim()
        : "";

  if (!message) {
    return Response.json(
      {
        error:
          '"message" 또는 "category" 필드가 필요합니다. 예: { "message": "육아 콘텐츠 추천해줘" }',
      },
      { status: 400 }
    );
  }

  try {
    // ──────────────────────────────────────────────
    // 2. 오케스트레이터 호출 — 어떤 에이전트를 쓸지 판단
    // ──────────────────────────────────────────────
    // Spring 비유: Facade Service에 요청을 위임하면,
    // 내부적으로 적절한 전문 Service를 선택하여 호출합니다.
    //
    // 비용 최적화:
    //   - 이 단계: Opus 4.6 (입력 ~500토큰, 출력 ~150토큰) ≈ $0.006
    //   - 다음 단계: Sonnet 4.6 (입력 ~1000토큰, 출력 ~2000토큰) ≈ $0.033
    //   - 전부 Opus였다면: ≈ $0.055 → 약 40% 절감

    const decision = await routeRequest(message);

    // ──────────────────────────────────────────────
    // 3. 판단 결과에 따라 서브 에이전트 실행
    // ──────────────────────────────────────────────
    // Spring 비유: switch문이 Spring Batch의 Flow/Decision과 유사합니다.
    // JobExecutionDecider가 반환한 FlowExecutionStatus에 따라
    // 어떤 Step을 실행할지 분기합니다.

    switch (decision.agent) {
      // ── 콘텐츠 제안 에이전트 (Sonnet) ──
      case "content": {
        const result = await generateContentSuggestions(
          decision.params.category,
          decision.params.userMessage,
          decision.params.additionalInstructions
        );
        return Response.json(
          {
            type: "content" as const,
            orchestrator: {
              agent: decision.agent,
              reasoning: decision.reasoning,
            },
            data: result,
          },
          { status: 200 }
        );
      }

      // ── 해시태그 분석 에이전트 (Sonnet) ──
      case "hashtag": {
        const result = await analyzeHashtags(
          decision.params.category,
          decision.params.userMessage,
          decision.params.additionalInstructions
        );
        return Response.json(
          {
            type: "hashtag" as const,
            orchestrator: {
              agent: decision.agent,
              reasoning: decision.reasoning,
            },
            data: result,
          },
          { status: 200 }
        );
      }

      // ── 스케줄 에이전트 (미구현) ──
      case "schedule": {
        return Response.json(
          {
            type: "schedule" as const,
            orchestrator: {
              agent: decision.agent,
              reasoning: decision.reasoning,
            },
            data: {
              message:
                "스케줄 에이전트는 아직 준비 중입니다. 곧 업데이트될 예정이에요!",
            },
          },
          { status: 200 }
        );
      }

      default: {
        // 타입 시스템에서 도달하면 안 되는 분기 — 안전장치
        return Response.json(
          { error: `알 수 없는 에이전트 타입: ${decision.agent}` },
          { status: 500 }
        );
      }
    }
  } catch (error) {
    // ──────────────────────────────────────────────
    // 에러 처리
    // ──────────────────────────────────────────────
    // Spring 비유: @ControllerAdvice + @ExceptionHandler
    const errorMessage =
      error instanceof Error ? error.message : "알 수 없는 오류가 발생했습니다.";

    console.error("[/api/agent] 에이전트 실행 실패:", errorMessage);

    return Response.json({ error: errorMessage }, { status: 500 });
  }
}
