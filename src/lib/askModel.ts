import { generateText } from "ai";
import { extractJson, findObjectWith } from "./aiJson";

/** 기본 모델은 Vercel 환경변수 AI_MODEL 로 바꿀 수 있다. 둘 다 AI Gateway 무료 등급에서 사용 가능 */
const PRIMARY_MODEL = process.env.AI_MODEL || "google/gemini-2.5-flash-lite";
/** 기본 모델이 실패하거나, 늦거나, 형식을 어기면 이 모델로 한 번 더 시도한다 */
const BACKUP_MODEL = "openai/gpt-4o-mini";

type JsonObject = Record<string, unknown>;

export function isTimeout(e: unknown): boolean {
  const err = e as { name?: string; message?: string; cause?: unknown } | null | undefined;
  if (!err) return false;
  return /timeout|abort/i.test(err.name ?? "") || /timed? ?out|aborted/i.test(err.message ?? "") || (err.cause ? isTimeout(err.cause) : false);
}

/**
 * AI 에게 JSON 답을 받는다. 기본 모델 → 예비 모델 순서로 최대 두 번 시도한다.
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
}): Promise<JsonObject | null> {
  let partial: JsonObject | null = null;
  let lastError: unknown = null;
  const models = [...new Set([PRIMARY_MODEL, BACKUP_MODEL])];

  for (const model of models) {
    const started = Date.now();
    try {
      const { text } = await generateText({
        model,
        system: opts.system,
        prompt: opts.prompt,
        // 짧은 글을 고치는 일이라 '생각' 단계는 끈다 (응답이 느려지는 가장 큰 원인). 예비 모델은 생각 기능이 없다
        ...(model === BACKUP_MODEL ? {} : { reasoning: "none" as const }),
        maxRetries: 0, // 재시도 대신 예비 모델로 넘어간다
        abortSignal: AbortSignal.timeout(opts.timeoutMs),
      });
      lastError = null;
      const json = extractJson(text);
      let found: JsonObject | null = null;
      for (const key of opts.keys) found ??= findObjectWith(json, key);
      if (found && opts.ok(found)) {
        console.info(`${opts.tag}: ${model} ok ${Date.now() - started}ms`);
        return found;
      }
      partial ??= found;
      console.warn(`${opts.tag}: ${model} malformed output ${Date.now() - started}ms`, text.slice(0, 300));
    } catch (e) {
      lastError = e;
      console.warn(`${opts.tag}: ${model} failed ${Date.now() - started}ms`, (e as Error).name, (e as Error).message);
    }
  }
  if (!partial && lastError) throw lastError;
  return partial;
}
