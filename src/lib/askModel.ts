import { createOpenAI } from "@ai-sdk/openai";
import { generateText, type LanguageModel } from "ai";
import { extractJson, findObjectWith } from "./aiJson";

type Choice = { id: string; model: LanguageModel; thinks: boolean };

/** AI Gateway 무료 등급에서 쓰는 모델. 기본 모델은 Vercel 환경변수 AI_MODEL 로 바꿀 수 있다 */
const GATEWAY_MODEL = process.env.AI_MODEL || "google/gemini-2.5-flash-lite";
const GATEWAY_BACKUP = "openai/gpt-4o-mini";
/** 관리자의 OpenAI API 키(OPENAI_API_KEY)로 직접 부르는 고급 모델 */
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-6.1-terra";

/** 시도할 모델 순서 (최대 2개). premium 이고 OpenAI 키가 있으면 OpenAI → Gemini, 아니면 Gemini → GPT-4o mini */
function pickModels(premium: boolean): Choice[] {
  const gateway: Choice = { id: GATEWAY_MODEL, model: GATEWAY_MODEL, thinks: true };
  const key = process.env.OPENAI_API_KEY?.trim();
  if (premium && key) {
    return [{ id: `openai-direct/${OPENAI_MODEL}`, model: createOpenAI({ apiKey: key })(OPENAI_MODEL), thinks: true }, gateway];
  }
  // GPT-4o mini 는 생각 기능이 없는 모델이라 관련 설정을 보내지 않는다
  return GATEWAY_MODEL === GATEWAY_BACKUP ? [{ ...gateway, thinks: false }] : [gateway, { id: GATEWAY_BACKUP, model: GATEWAY_BACKUP, thinks: false }];
}

type JsonObject = Record<string, unknown>;

export function isTimeout(e: unknown): boolean {
  const err = e as { name?: string; message?: string; cause?: unknown } | null | undefined;
  if (!err) return false;
  return /timeout|abort/i.test(err.name ?? "") || /timed? ?out|aborted/i.test(err.message ?? "") || (err.cause ? isTimeout(err.cause) : false);
}

/**
 * AI 에게 JSON 답을 받는다. pickModels 순서로 최대 두 번 시도한다.
 * - ok 를 통과한 첫 답을 돌려주고, 없으면 일부라도 쓸 수 있는 답을 돌려준다.
 * - 쓸 답이 없고 마지막 시도가 오류였으면 그 오류를 던진다. (오류 없이 답만 이상하면 null)
 */
export async function askForJson(opts: {
  tag: string;
  system: string;
  prompt: string;
  /** 답 객체를 찾을 때 기준이 되는 키 (앞에 있는 것부터) */
  keys: string[];
  ok: (o: JsonObject) => boolean;
  /** 모델 하나를 기다리는 최대 시간 */
  timeoutMs: number;
  /** true 면 OpenAI 키가 있을 때 고급 모델을 먼저 쓴다 (비용 발생) */
  premium?: boolean;
}): Promise<JsonObject | null> {
  let partial: JsonObject | null = null;
  let lastError: unknown = null;

  for (const { id, model, thinks } of pickModels(!!opts.premium)) {
    const started = Date.now();
    try {
      const { text } = await generateText({
        model,
        system: opts.system,
        prompt: opts.prompt,
        // 짧은 글을 고치는 일이라 '생각' 단계는 끈다 (응답이 느려지는 가장 큰 원인)
        ...(thinks ? { reasoning: "none" as const } : {}),
        // 일기 내용이 OpenAI 쪽 응답 기록에 저장되지 않게 한다
        providerOptions: { openai: { store: false } },
        maxRetries: 0, // 재시도 대신 예비 모델로 넘어간다
        abortSignal: AbortSignal.timeout(opts.timeoutMs),
      });
      lastError = null;
      const json = extractJson(text);
      let found: JsonObject | null = null;
      for (const key of opts.keys) found ??= findObjectWith(json, key);
      if (found && opts.ok(found)) {
        console.info(`${opts.tag}: ${id} ok ${Date.now() - started}ms`);
        return found;
      }
      partial ??= found;
      console.warn(`${opts.tag}: ${id} malformed output ${Date.now() - started}ms`, text.slice(0, 300));
    } catch (e) {
      lastError = e;
      console.warn(`${opts.tag}: ${id} failed ${Date.now() - started}ms`, (e as Error).name, (e as Error).message);
    }
  }
  if (!partial && lastError) throw lastError;
  return partial;
}
