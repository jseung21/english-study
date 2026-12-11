import type { DiaryFeedback } from "./types";

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? "" : String(v));

/** 일부 수정 사항을 원문에 적용해 고쳐 쓴 일기를 만든다 (모델이 corrected 를 빠뜨렸을 때) */
function applyCorrections(original: string, corrections: DiaryFeedback["corrections"]): string {
  let out = original;
  for (const c of corrections) if (c.original && c.corrected && out.includes(c.original)) out = out.replace(c.original, c.corrected);
  return out;
}

/** AI 응답이 형식을 어겨도 화면이 깨지지 않도록 정리한다 */
export function normalizeFeedback(raw: unknown, original: string): DiaryFeedback {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const corrections = (Array.isArray(r.corrections) ? r.corrections : [])
    .map((c) => {
      const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
      return { original: str(o.original), corrected: str(o.corrected), reason: str(o.reason) };
    })
    .filter((c) => c.original || c.corrected)
    .filter((c) => c.original.trim() !== c.corrected.trim()) // 바뀐 게 없는 항목 제외
    .slice(0, 12);
  const expressions = (Array.isArray(r.expressions) ? r.expressions : [])
    .map((x) => {
      if (typeof x === "string") return { expression: x, meaning: "", example: "" };
      const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      return { expression: str(o.expression), meaning: str(o.meaning), example: str(o.example) };
    })
    .filter((x) => x.expression)
    .slice(0, 4);
  let score = Math.round(Number(r.score));
  if (!Number.isFinite(score)) score = 0;
  score = Math.max(0, Math.min(100, score));
  const corrected = str(r.corrected).trim() || applyCorrections(original, corrections);
  return { corrected, score, overall: str(r.overall), corrections, expressions };
}

/** 모델이 핵심 항목(고쳐 쓴 일기)을 제대로 냈는지 */
export function feedbackLooksValid(raw: unknown): boolean {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return typeof r.corrected === "string" && r.corrected.trim().length > 0 && typeof r.overall === "string";
}
