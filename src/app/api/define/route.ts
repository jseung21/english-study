import { createClient } from "@supabase/supabase-js";
import { generateText, jsonSchema, Output } from "ai";

export const maxDuration = 60;

type Def = { lemma: string; pos: string; meaning: string; sentence_ko: string };

const schema = jsonSchema<Def>({
  type: "object",
  additionalProperties: false,
  required: ["lemma", "pos", "meaning", "sentence_ko"],
  properties: {
    lemma: { type: "string", description: "Dictionary form of the word (e.g. 'ran' -> 'run')" },
    pos: { type: "string", description: "Part of speech in Korean, e.g. 동사, 명사, 형용사, 부사, 전치사, 숙어" },
    meaning: { type: "string", description: "Concise Korean meaning that fits THIS sentence (1-2 short phrases)" },
    sentence_ko: { type: "string", description: "Natural Korean translation of the whole sentence" },
  },
});

export async function POST(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: ue } = await sb.auth.getUser(token);
  if (ue || !u.user) return Response.json({ error: "로그인이 만료되었습니다." }, { status: 401 });

  let word = "";
  let sentence = "";
  try {
    const b = await req.json();
    word = String(b.word ?? "").slice(0, 60).trim();
    sentence = String(b.sentence ?? "").slice(0, 600).trim();
  } catch {
    return Response.json({ error: "잘못된 요청" }, { status: 400 });
  }
  if (!/^[A-Za-z][A-Za-z'’-]*$/.test(word)) return Response.json({ error: "영어 단어가 아닙니다." }, { status: 400 });

  try {
    const { output } = await generateText({
      model: process.env.AI_MODEL || "nvidia/nemotron-3.5-lightning-free",
      system:
        "You are an English-Korean dictionary for Korean learners reading English novels. Explain the given word as it is used in the given sentence. Answer briefly.",
      prompt: `Word: ${word}\nSentence: ${sentence || "(none)"}`,
      output: Output.object({ schema, name: "definition" }),
      maxRetries: 1,
    });
    const o = (output && typeof output === "object" ? output : {}) as Record<string, unknown>;
    const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const def: Def = { lemma: s(o.lemma) || word.toLowerCase(), pos: s(o.pos), meaning: s(o.meaning), sentence_ko: s(o.sentence_ko) };
    if (!def.meaning) return Response.json({ error: "뜻을 가져오지 못했어요. 다시 눌러 주세요." }, { status: 502 });
    return Response.json(def);
  } catch (e) {
    console.error("define error", e);
    const msg = (e as Error).message ?? "";
    const setup = /customer_verification_required|credit card|free tier|top-up|RestrictedModels/i.test(msg);
    return Response.json({ error: setup ? "AI 사용 설정이 아직 안 되어 있어요 (관리자 확인 필요)." : "뜻을 가져오지 못했어요." }, { status: 502 });
  }
}
