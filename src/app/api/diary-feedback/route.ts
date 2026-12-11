import { createClient } from "@supabase/supabase-js";
import { generateText, jsonSchema, Output } from "ai";
import type { DiaryFeedback } from "@/lib/types";
import { feedbackLooksValid, normalizeFeedback } from "@/lib/normalizeFeedback";

export const maxDuration = 120;

const schema = jsonSchema<DiaryFeedback>({
  type: "object",
  additionalProperties: false,
  required: ["corrected", "score", "overall", "corrections", "expressions"],
  properties: {
    corrected: { type: "string", description: "The full diary rewritten with natural, correct English, keeping the writer's meaning, tone and level." },
    score: { type: "integer", minimum: 0, maximum: 100, description: "Overall writing score" },
    overall: { type: "string", description: "2-4 sentences of warm, encouraging overall feedback in Korean" },
    corrections: {
      type: "array",
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["original", "corrected", "reason"],
        properties: {
          original: { type: "string" },
          corrected: { type: "string" },
          reason: { type: "string", description: "Short explanation in Korean" },
        },
      },
    },
    expressions: {
      type: "array",
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["expression", "meaning", "example"],
        properties: {
          expression: { type: "string", description: "A useful natural English expression related to the diary" },
          meaning: { type: "string", description: "Meaning in Korean" },
          example: { type: "string", description: "Example sentence in English" },
        },
      },
    },
  },
});

const SYSTEM = `You are a kind, encouraging English writing tutor for a Korean family (adults and children).
Correct the student's English diary.
- Keep the student's meaning, voice and roughly their level; do not make it fancy. Fix grammar, spelling, word choice and unnatural phrasing.
- If the student wrote some Korean words, translate them naturally into English in the corrected version.
- "corrections": list the most important fixes (max 12) with the original fragment, corrected fragment, and a short reason in Korean.
- "expressions": suggest up to 4 natural expressions the student could use next time, related to the diary topic.
- "overall": warm feedback in Korean (praise first, then 1-2 key tips).
- "score": 0-100 considering grammar, vocabulary and clarity relative to effort. Be encouraging.
- Always return ALL five fields. "corrected" is required even if there are no mistakes (then repeat the diary). Each item of "expressions" must be an object with expression, meaning, example.`;

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });

  let entryId: string | undefined;
  try {
    ({ entryId } = await req.json());
  } catch {
    return Response.json({ error: "잘못된 요청" }, { status: 400 });
  }
  if (!entryId) return Response.json({ error: "entryId가 필요합니다." }, { status: 400 });

  // 사용자의 토큰으로 접속 → RLS 로 본인 일기만 접근 가능
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await sb.auth.getUser(token);
  if (userErr || !userData.user) return Response.json({ error: "로그인이 만료되었습니다. 다시 로그인해 주세요." }, { status: 401 });

  const { data: entry, error } = await sb.from("diary_entries").select("id,title,content").eq("id", entryId).maybeSingle();
  if (error || !entry) return Response.json({ error: "일기를 찾을 수 없습니다." }, { status: 404 });
  if (!entry.content?.trim()) return Response.json({ error: "내용이 비어 있습니다." }, { status: 400 });
  if (entry.content.length > 6000) return Response.json({ error: "일기가 너무 깁니다 (6000자 이하)." }, { status: 400 });

  try {
    // 무료 모델은 가끔 형식을 어기므로 한 번 더 시도하고, 그래도 부족하면 정리해서 사용
    let raw: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { output } = await generateText({
          model: process.env.AI_MODEL || "nvidia/nemotron-3.5-lightning-free",
          system: SYSTEM,
          prompt: `Title: ${entry.title ?? "(none)"}\n\nDiary:\n${entry.content}`,
          output: Output.object({ schema, name: "diary_feedback" }),
          maxRetries: 1,
        });
        raw = output;
      } catch (e) {
        if (attempt === 1 || /customer_verification_required|credit card|free tier|top-up|RestrictedModels/i.test(String(e))) throw e;
        console.warn("diary-feedback retry after error", (e as Error).message);
        continue;
      }
      if (feedbackLooksValid(raw)) break;
      console.warn("diary-feedback: malformed output, attempt", attempt + 1);
    }
    const feedback: DiaryFeedback = normalizeFeedback(raw, entry.content);
    if (!feedback.overall && feedback.corrections.length === 0 && feedback.corrected === entry.content && feedback.score === 0) {
      return Response.json({ error: "AI가 올바른 첨삭 결과를 만들지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 502 });
    }
    const { error: upErr } = await sb.from("diary_entries").update({ feedback, feedback_at: new Date().toISOString() }).eq("id", entry.id);
    if (upErr) return Response.json({ error: "결과 저장 실패: " + upErr.message }, { status: 500 });
    return Response.json({ feedback });
  } catch (e) {
    console.error("diary-feedback error", e);
    const msg = (e as Error).message ?? "";
    const hint = /customer_verification_required|credit card|free tier|top-up|RestrictedModels/i.test(msg + String((e as { cause?: unknown }).cause ?? ""))
      ? " (AI 사용 설정이 아직 안 되어 있어요. 관리자: Vercel 대시보드 → AI Gateway에서 결제 카드 등록과 크레딧 충전이 필요합니다)"
      : /auth|credential|api key|oidc|401|403/i.test(msg)
      ? " (Vercel AI Gateway 인증 문제: Vercel 프로젝트에서 AI Gateway가 활성화되어 있는지 확인하세요)"
      : "";
    return Response.json({ error: "AI 첨삭 중 오류가 발생했습니다." + hint }, { status: 502 });
  }
}
