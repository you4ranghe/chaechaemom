"use client";

/**
 * page.tsx — 인스타그램 AI 에이전트 플랫폼 메인 페이지
 *
 * 멀티 에이전트 구조:
 * - 사용자가 자연어 메시지를 입력
 * - 오케스트레이터(Opus)가 적절한 에이전트를 선택
 * - 선택된 에이전트(Sonnet)가 실행
 * - 결과 타입(content / hashtag / schedule)에 따라 다른 UI로 표시
 *
 * Spring 비유: 이 컴포넌트 = 프론트엔드 View (Thymeleaf 템플릿)
 * API 응답의 "type" 필드에 따라 렌더링을 분기합니다.
 */

import { useState } from "react";

// ──────────────────────────────────────────────
// 타입 정의
// ──────────────────────────────────────────────

/** 콘텐츠 제안 에이전트 결과 */
interface ContentSuggestion {
  topic: string;
  caption: string;
  hashtags: string[];
}

interface ContentData {
  category: string;
  suggestions: ContentSuggestion[];
}

/** 해시태그 에이전트 결과 */
interface HashtagRecommendation {
  tag: string;
  tier: "large" | "medium" | "niche";
  estimatedPosts: string;
  reason: string;
}

interface HashtagData {
  category: string;
  strategy: string;
  recommendations: HashtagRecommendation[];
  tips: string[];
}

/** 오케스트레이터 판단 정보 */
interface OrchestratorInfo {
  agent: string;
  reasoning: string;
}

/** API 응답 통합 타입 — type 필드로 어떤 에이전트의 결과인지 구분 */
type ApiResponse =
  | { type: "content"; orchestrator: OrchestratorInfo; data: ContentData }
  | { type: "hashtag"; orchestrator: OrchestratorInfo; data: HashtagData }
  | { type: "schedule"; orchestrator: OrchestratorInfo; data: { message: string } };

// ──────────────────────────────────────────────
// 해시태그 tier별 라벨/색상 매핑
// ──────────────────────────────────────────────
const TIER_STYLES: Record<string, { label: string; bg: string; text: string }> = {
  large: { label: "대형", bg: "bg-red-50 dark:bg-red-900/30", text: "text-red-600 dark:text-red-300" },
  medium: { label: "중형", bg: "bg-amber-50 dark:bg-amber-900/30", text: "text-amber-600 dark:text-amber-300" },
  niche: { label: "니치", bg: "bg-green-50 dark:bg-green-900/30", text: "text-green-600 dark:text-green-300" },
};

// ──────────────────────────────────────────────
// 컴포넌트
// ──────────────────────────────────────────────

export default function Home() {
  // 자연어 메시지 입력값 (카테고리 전용이 아닌 자유 입력)
  const [message, setMessage] = useState("육아 관련 게시물 아이디어 줘");
  // 로딩 상태
  const [isLoading, setIsLoading] = useState(false);
  // API 응답 결과 (콘텐츠 / 해시태그 / 스케줄)
  const [result, setResult] = useState<ApiResponse | null>(null);
  // 에러 메시지
  const [error, setError] = useState<string | null>(null);

  // ──────────────────────────────────────────────
  // 폼 제출 핸들러
  // ──────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setResult(null);
    setError(null);
    setIsLoading(true);

    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? "서버 오류가 발생했습니다.");
        return;
      }

      setResult(data as ApiResponse);
    } catch {
      setError("네트워크 오류가 발생했습니다. 인터넷 연결을 확인해 주세요.");
    } finally {
      setIsLoading(false);
    }
  }

  // ──────────────────────────────────────────────
  // 빠른 예시 버튼들 — 각 에이전트 타입별 예시
  // ──────────────────────────────────────────────

  const examples = [
    { label: "콘텐츠 제안", text: "육아 관련 인스타 게시물 아이디어 줘" },
    { label: "해시태그 분석", text: "육아 해시태그 추천해줘" },
    { label: "스케줄 (미구현)", text: "이번 주 게시 스케줄 잡아줘" },
  ];

  // ──────────────────────────────────────────────
  // 렌더링
  // ──────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gradient-to-br from-pink-50 to-purple-50 dark:from-zinc-900 dark:to-zinc-800 px-4 py-12">
      <div className="mx-auto max-w-2xl">
        {/* ── 헤더 ── */}
        <header className="mb-10 text-center">
          <h1 className="text-3xl font-bold text-zinc-800 dark:text-zinc-100">
            📸 인스타그램 AI 에이전트
          </h1>
          <p className="mt-2 text-zinc-500 dark:text-zinc-400">
            무엇이든 물어보세요 — AI가 적절한 전문 에이전트를 자동으로 선택합니다
          </p>
        </header>

        {/* ── 빠른 예시 버튼 ── */}
        <div className="mb-4 flex flex-wrap justify-center gap-2">
          {examples.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => setMessage(ex.text)}
              disabled={isLoading}
              className="rounded-full border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-1.5 text-xs text-zinc-600 dark:text-zinc-300 transition-colors hover:border-purple-300 hover:text-purple-600 disabled:opacity-50"
            >
              {ex.label}
            </button>
          ))}
        </div>

        {/* ── 입력 폼 ── */}
        <form
          onSubmit={handleSubmit}
          className="flex gap-3 rounded-2xl bg-white dark:bg-zinc-800 p-4 shadow-md"
        >
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="예: 육아 콘텐츠 추천해줘, 여행 해시태그 분석해줘"
            disabled={isLoading}
            required
            className="flex-1 rounded-xl border border-zinc-200 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-700 px-4 py-2.5 text-zinc-800 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-purple-400 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isLoading || !message.trim()}
            className="rounded-xl bg-purple-500 px-5 py-2.5 font-semibold text-white transition-colors hover:bg-purple-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? "분석 중…" : "요청하기"}
          </button>
        </form>

        {/* ── 로딩 스피너 ── */}
        {isLoading && (
          <div className="mt-10 flex flex-col items-center gap-3 text-purple-500">
            <svg
              className="h-10 w-10 animate-spin"
              viewBox="0 0 24 24"
              fill="none"
              aria-label="로딩 중"
            >
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
            </svg>
            <span className="text-sm text-zinc-500">
              오케스트레이터가 적절한 에이전트를 선택하는 중이에요…
            </span>
          </div>
        )}

        {/* ── 에러 메시지 ── */}
        {error && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 dark:border-red-700 dark:bg-red-900/20 px-5 py-4 text-red-600 dark:text-red-400">
            <strong>오류:</strong> {error}
          </div>
        )}

        {/* ── 오케스트레이터 판단 정보 ── */}
        {result && (
          <div className="mt-6 rounded-xl bg-purple-50 dark:bg-purple-900/20 px-4 py-3 text-sm text-purple-700 dark:text-purple-300">
            <strong>에이전트:</strong>{" "}
            {result.type === "content"
              ? "콘텐츠 제안"
              : result.type === "hashtag"
                ? "해시태그 분석"
                : "스케줄"}{" "}
            <span className="text-purple-400 dark:text-purple-500">|</span>{" "}
            <strong>판단 근거:</strong> {result.orchestrator.reasoning}
          </div>
        )}

        {/* ── 콘텐츠 제안 결과 ── */}
        {result?.type === "content" && (
          <section className="mt-6">
            <h2 className="mb-4 text-lg font-semibold text-zinc-700 dark:text-zinc-200">
              🎯 &ldquo;{result.data.category}&rdquo; 콘텐츠 제안
            </h2>
            <ul className="flex flex-col gap-5">
              {result.data.suggestions.map((item, index) => (
                <li
                  key={index}
                  className="rounded-2xl bg-white dark:bg-zinc-800 p-5 shadow-sm ring-1 ring-zinc-100 dark:ring-zinc-700"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-purple-100 dark:bg-purple-900 text-sm font-bold text-purple-600 dark:text-purple-300">
                      {index + 1}
                    </span>
                    <h3 className="font-semibold text-zinc-800 dark:text-zinc-100">
                      {item.topic}
                    </h3>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {item.caption}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {item.hashtags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-purple-50 dark:bg-purple-900/30 px-3 py-1 text-xs font-medium text-purple-600 dark:text-purple-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ── 해시태그 분석 결과 ── */}
        {result?.type === "hashtag" && (
          <section className="mt-6">
            <h2 className="mb-2 text-lg font-semibold text-zinc-700 dark:text-zinc-200">
              🏷️ &ldquo;{result.data.category}&rdquo; 해시태그 전략
            </h2>
            <p className="mb-5 text-sm text-zinc-500 dark:text-zinc-400">
              {result.data.strategy}
            </p>

            {/* 해시태그 목록 — tier별로 그룹핑 */}
            {(["large", "medium", "niche"] as const).map((tier) => {
              const items = result.data.recommendations.filter(
                (r) => r.tier === tier
              );
              if (items.length === 0) return null;
              const style = TIER_STYLES[tier];
              return (
                <div key={tier} className="mb-5">
                  <h3 className="mb-2 text-sm font-semibold text-zinc-600 dark:text-zinc-300">
                    {style.label} 해시태그
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {items.map((item) => (
                      <li
                        key={item.tag}
                        className="flex items-center justify-between rounded-xl bg-white dark:bg-zinc-800 px-4 py-3 ring-1 ring-zinc-100 dark:ring-zinc-700"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${style.bg} ${style.text}`}
                          >
                            {style.label}
                          </span>
                          <span className="font-medium text-zinc-800 dark:text-zinc-100">
                            {item.tag}
                          </span>
                        </div>
                        <div className="text-right">
                          <div className="text-xs text-zinc-400">
                            ~{item.estimatedPosts} 게시물
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            {item.reason}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}

            {/* 사용 팁 */}
            {result.data.tips.length > 0 && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 p-4">
                <h3 className="mb-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
                  💡 사용 팁
                </h3>
                <ul className="flex flex-col gap-1.5">
                  {result.data.tips.map((tip, i) => (
                    <li
                      key={i}
                      className="text-sm text-amber-600 dark:text-amber-400"
                    >
                      • {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* ── 스케줄 결과 (미구현 안내) ── */}
        {result?.type === "schedule" && (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20 px-5 py-4 text-amber-700 dark:text-amber-300">
            📅 {result.data.message}
          </div>
        )}
      </div>
    </div>
  );
}
