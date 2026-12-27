"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { canRecognize, compareSpeech, listenForSentence, speak, stopSpeaking } from "@/lib/speech";
import type { SpeakSentence } from "@/lib/types";

export type TestItem = { sentenceId: number; no: number; ko: string; en: string };
export type TestDetail = { sentence_id: number; no: number; ko: string; en: string; passed: boolean; score: number; heard: string; attempts: number };
export type TestResult = { id?: string; day: number; total: number; passed: number; threshold: number; created_at: string; details?: TestDetail[] };

const MAX_ATTEMPTS = 3;

/** 문장 하나에 영어/한국어가 여러 줄이면 줄 수가 같을 때 각각 문항으로, 아니면 첫 줄끼리 짝지음 */
export function buildItems(sentences: SpeakSentence[]): TestItem[] {
  const items: TestItem[] = [];
  for (const s of sentences) {
    if (!s.ko) continue;
    const en = s.en.split("\n").map((x) => x.trim()).filter(Boolean);
    const ko = s.ko.split("\n").map((x) => x.trim()).filter(Boolean);
    if (!en.length || !ko.length) continue;
    if (en.length === ko.length) en.forEach((e, i) => items.push({ sentenceId: s.id, no: s.no, en: e, ko: ko[i] }));
    else items.push({ sentenceId: s.id, no: s.no, en: en[0], ko: ko[0] });
  }
  return items;
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Phase = "setup" | "run" | "done";

export default function SpeakTest({
  day,
  dayTitle,
  sentences,
  rate,
  onClose,
  onSaved,
  alreadyDone,
  onCompleted,
  onNextDay,
}: {
  day: number;
  dayTitle: string;
  sentences: SpeakSentence[];
  rate: number;
  onClose: () => void;
  onSaved: (r: TestResult) => void;
  alreadyDone?: boolean;
  onCompleted?: (day: number, completedAt: string) => void;
  onNextDay?: () => void;
}) {
  const all = useMemo(() => buildItems(sentences), [sentences]);
  const [phase, setPhase] = useState<Phase>("setup");
  const [count, setCount] = useState<number>(0); // 0 = 전체
  const [threshold, setThreshold] = useState(80);
  const [items, setItems] = useState<TestItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [results, setResults] = useState<TestDetail[]>([]);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(false); // 틀린 문제 재도전은 기록하지 않음
  const recognizable = canRecognize();
  const [justCompleted, setJustCompleted] = useState(false);
  // 한 사이클 = 전체 문항 테스트 + 이어서 하는 '틀린 문제만 다시'. 누적으로 모든 문항을 통과하면 학습완료
  const fullRun = useRef(false);
  const cumPassed = useRef<Set<string>>(new Set());
  const fullTestId = useRef<string | null>(null);
  const [cumCount, setCumCount] = useState(0);
  const [cycleFull, setCycleFull] = useState(false); // 화면 표시용 (fullRun 과 같은 값)
  const keyOf = (sentenceId: number, en: string) => `${sentenceId}|${en}`;

  function newCycle(full: boolean) {
    fullRun.current = full;
    setCycleFull(full);
    cumPassed.current = new Set();
    fullTestId.current = null;
    setCumCount(0);
  }

  useEffect(() => () => stopSpeaking(), []);

  function start(list: TestItem[]) {
    setItems(list);
    setIdx(0);
    setResults([]);
    setPhase("run");
  }

  const finishItem = useCallback(
    (d: TestDetail) => {
      setResults((r) => {
        const next = [...r, d];
        if (next.length >= items.length) setPhase("done");
        return next;
      });
      setIdx((i) => i + 1);
    },
    [items.length],
  );

  async function markCompleteIfDone() {
    if (!fullRun.current || alreadyDone || cumPassed.current.size < all.length) return;
    fullRun.current = false; // 한 번만
    const { data: d, error } = await supabase()
      .from("speak_day_done")
      .upsert({ day, test_id: fullTestId.current }, { onConflict: "user_id,day", ignoreDuplicates: true })
      .select("completed_at")
      .maybeSingle();
    if (error) return alert("학습완료 저장 실패: " + error.message);
    setJustCompleted(true);
    onCompleted?.(day, (d as { completed_at?: string } | null)?.completed_at ?? new Date().toISOString());
  }

  // 결과 저장 + 누적 통과 집계
  useEffect(() => {
    if (phase !== "done" || results.length === 0) return;
    results.filter((r) => r.passed).forEach((r) => cumPassed.current.add(keyOf(r.sentence_id, r.en)));
    setCumCount(cumPassed.current.size);
    if (retry) {
      // 재도전 결과는 기록하지 않지만, 통과한 문항은 이번 사이클 누적에 반영
      markCompleteIfDone();
      return;
    }
    if (saving) return;
    setSaving(true);
    const passed = results.filter((r) => r.passed).length;
    supabase()
      .from("speak_tests")
      .insert({ day, total: results.length, passed, threshold, details: results })
      .select("id,day,total,passed,threshold,created_at")
      .single()
      .then(({ data, error }) => {
        if (error) return alert("테스트 결과 저장 실패: " + error.message);
        const saved = data as TestResult;
        fullTestId.current = saved.id ?? null;
        onSaved(saved);
        markCompleteIfDone();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const passedCount = results.filter((r) => r.passed).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900 text-white flex flex-col">
      <div className="flex items-center gap-3 p-4 text-sm text-slate-300">
        <span className="font-semibold text-white">📝 {day}일차 테스트</span>
        <span className="truncate">{dayTitle}</span>
        {phase === "run" && (
          <span className="ml-auto shrink-0">
            {Math.min(idx + 1, items.length)} / {items.length} · 통과 {passedCount}
          </span>
        )}
        <button
          onClick={() => {
            if (phase === "run" && results.length > 0 && !confirm("테스트를 중단할까요? 결과는 저장되지 않아요.")) return;
            onClose();
          }}
          className={`text-2xl leading-none px-2 ${phase === "run" ? "" : "ml-auto"}`}
        >
          ✕
        </button>
      </div>
      {phase === "run" && (
        <div className="h-1 bg-slate-700">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(results.length / items.length) * 100}%` }} />
        </div>
      )}

      {phase === "setup" && (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md space-y-6 text-center">
            <div>
              <div className="text-5xl mb-3">📝</div>
              <h2 className="text-2xl font-bold">한국어를 보고 영어로 말해 보세요</h2>
              <p className="mt-2 text-sm font-semibold text-amber-300">
                {alreadyDone ? "✅ 이미 학습완료한 회차예요" : `🏅 전체 ${all.length}문항을 모두 통과하면 학습완료 (틀린 문제 재도전 통과도 인정)`}
              </p>
              <p className="text-slate-300 mt-2 text-sm leading-relaxed">
                이 일차의 문장 {all.length}개가 무작위 순서로 나와요. 🎤 버튼을 누르고 영어로 말하면 발음을 듣고 일치율이 기준 이상이면 통과예요. 문항마다 {MAX_ATTEMPTS}번까지 시도할 수 있어요. 영어 문장은 단어 수만큼 칸으로 보이고, 막히면 💡 힌트를 볼 수 있어요.
              </p>
              {!recognizable && (
                <p className="mt-3 text-amber-300 text-sm">
                  이 브라우저는 음성 인식을 지원하지 않아요. 정답을 확인하고 스스로 통과/실패를 선택하는 방식으로 진행돼요. (Chrome·Edge·Safari 권장)
                </p>
              )}
            </div>
            {all.length === 0 ? (
              <p className="text-slate-400">이 일차에는 테스트할 한국어 문장이 없어요.</p>
            ) : (
              <>
                <div>
                  <div className="text-xs text-slate-400 mb-2">문항 수</div>
                  <div className="flex justify-center gap-2">
                    {[0, 10, 5].filter((n) => n === 0 || n < all.length).map((n) => (
                      <Choice key={n} on={count === n} onClick={() => setCount(n)}>
                        {n === 0 ? `전체 ${all.length}` : `${n}문항`}
                      </Choice>
                    ))}
                  </div>
                </div>
                {recognizable && (
                  <div>
                    <div className="text-xs text-slate-400 mb-2">통과 기준 (일치율)</div>
                    <div className="flex justify-center gap-2">
                      {[70, 80, 90].map((t) => (
                        <Choice key={t} on={threshold === t} onClick={() => setThreshold(t)}>
                          {t}%
                        </Choice>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  className="w-full rounded-xl bg-emerald-600 py-4 text-lg font-bold hover:bg-emerald-500"
                  onClick={() => {
                    const s = shuffle(all);
                    newCycle(!count || count >= all.length);
                    setRetry(false);
                    setSaving(false);
                    start(count ? s.slice(0, count) : s);
                  }}
                >
                  테스트 시작
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {phase === "run" && items[idx] && (
        <QuestionCard key={idx} item={items[idx]} threshold={threshold} rate={rate} recognizable={recognizable} onDone={finishItem} />
      )}

      {phase === "done" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="text-center">
              <div className="text-6xl mb-2">{passedCount === results.length ? "🏆" : passedCount / results.length >= 0.8 ? "🎉" : "💪"}</div>
              <div className="text-4xl font-bold">
                {passedCount} / {results.length}
              </div>
              <div className="text-slate-300 mt-1">
                통과율 {Math.round((passedCount / results.length) * 100)}% · 기준 {threshold}%{retry ? " · 재도전(기록 안 함)" : saving ? " · 기록 저장됨" : ""}
              </div>
            </div>
            {results.some((r) => !r.passed) && (
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="font-semibold mb-3">다시 연습할 문장</div>
                <ul className="space-y-3">
                  {results
                    .filter((r) => !r.passed)
                    .map((r, i) => (
                      <li key={i} className="flex gap-3 items-start">
                        <button className="rounded-lg bg-slate-700 px-2 py-1 text-sm shrink-0" onClick={() => speak(r.en, rate)}>
                          🔊
                        </button>
                        <div className="min-w-0">
                          <div className="text-slate-300 text-sm">{r.ko}</div>
                          <div className="font-medium">{r.en}</div>
                          {r.heard && (
                            <div className="text-xs text-slate-400">
                              내가 말한 것: “{r.heard}” ({r.score}%)
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                </ul>
              </div>
            )}
            {justCompleted && (
              <div className="rounded-2xl bg-amber-400/15 ring-1 ring-amber-300/40 p-5 text-center">
                <div className="text-2xl font-bold text-amber-200">🏅 {day}일차 학습완료!</div>
                <p className="mt-1 text-sm text-amber-100/80">모든 문장을 통과했어요. 다음에 ‘소리내어 말하기’를 열면 다음 회차부터 시작해요.</p>
                {onNextDay && (
                  <button className="mt-4 w-full rounded-xl bg-amber-400 py-3 font-bold text-slate-900" onClick={onNextDay}>
                    다음 회차로 가기 →
                  </button>
                )}
              </div>
            )}
            {!justCompleted && !alreadyDone && cycleFull && cumCount < all.length && (
              <div className="rounded-xl bg-white/5 px-4 py-3 text-center text-sm">
                <div className="font-semibold text-amber-200">
                  🏅 이번 사이클 누적 통과 {cumCount} / {all.length}
                </div>
                <div className="mt-0.5 text-slate-300">‘틀린 문제만 다시’로 남은 {all.length - cumCount}문항을 통과하면 학습완료예요.</div>
              </div>
            )}
            {!justCompleted && !retry && !alreadyDone && !cycleFull && passedCount === results.length && items.length < all.length && (
              <p className="text-center text-sm text-amber-200">🏅 학습완료는 ‘전체 {all.length}문항’ 테스트(와 이어지는 재도전)로 모두 통과해야 돼요.</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {results.some((r) => !r.passed) ? (
                <button
                  className="rounded-xl bg-amber-500 py-4 font-bold"
                  onClick={() => {
                    const failed = results.filter((r) => !r.passed).map((r) => items.find((it) => it.sentenceId === r.sentence_id && it.en === r.en && it.ko === r.ko)!).filter(Boolean);
                    setRetry(true);
                    start(shuffle(failed));
                  }}
                >
                  틀린 문제만 다시
                </button>
              ) : (
                <button
                  className="rounded-xl bg-slate-700 py-4 font-bold"
                  onClick={() => {
                    setSaving(false);
                    setRetry(false);
                    newCycle(true);
                    start(shuffle(all));
                  }}
                >
                  한 번 더
                </button>
              )}
              <button className="rounded-xl bg-emerald-600 py-4 font-bold" onClick={onClose}>
                완료
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`rounded-full px-4 py-2 text-sm border ${on ? "bg-white text-slate-900 border-white font-semibold" : "border-slate-500 text-slate-200"}`}>
      {children}
    </button>
  );
}

/** 단어에서 앞뒤 문장부호를 떼어 낸다. "(that)" → ["(", "that", ")"] */
function splitWord(token: string): [string, string, string] {
  const m = token.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
  return m ? [m[1], m[2], m[3]] : ["", token, ""];
}

/** 힌트 단계: 1 = 모든 단어의 첫 글자, 2 = 짝수 번째 단어 공개. 두 단어 이하는 2단계가 곧 정답이라 1단계까지만 */
function maxHint(en: string): number {
  return en.split(/\s+/).filter((w) => splitWord(w)[1]).length > 2 ? 2 : 1;
}

/** 영어 문장을 단어별 칸(실루엣)으로 보여 준다. 칸 너비는 실제 단어 길이와 같고, 맞힌 단어와 힌트만 글자가 보인다 */
function Silhouette({ en, hint, matched }: { en: string; hint: number; matched?: boolean[] }) {
  // compareSpeech의 marks와 순서가 같도록 똑같이 공백으로 나눈다
  const tokens = en.split(/\s+/).filter(Boolean).map(splitWord);
  const total = tokens.filter(([, core]) => core).length;
  return (
    <div className="mt-6">
      <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">{total}단어</span>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-2 text-lg sm:text-2xl font-medium">
        {tokens.map(([lead, core, trail], i) => {
          if (!core) return <span key={i} className="text-slate-400">{lead}</span>;
          const ok = matched?.[i];
          const byHint = hint >= 2 && i % 2 === 1;
          const letters = Array.from(core);
          return (
            <span key={i} className="inline-flex items-center text-slate-400">
              {lead}
              <span className={`rounded-md px-1.5 py-0.5 ${ok ? "bg-emerald-500/20 text-emerald-200" : byHint ? "bg-amber-400/20 text-amber-200" : "bg-slate-600 text-amber-200"}`}>
                {ok || byHint ? (
                  core
                ) : (
                  <>
                    <span className={hint >= 1 ? "" : "invisible"}>{letters[0]}</span>
                    <span className="invisible">{letters.slice(1).join("")}</span>
                  </>
                )}
              </span>
              {trail}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function QuestionCard({
  item,
  threshold,
  rate,
  recognizable,
  onDone,
}: {
  item: TestItem;
  threshold: number;
  rate: number;
  recognizable: boolean;
  onDone: (d: TestDetail) => void;
}) {
  const [attempts, setAttempts] = useState(0);
  const [listening, setListening] = useState(false);
  const [best, setBest] = useState<{ score: number; heard: string; marks: { word: string; ok: boolean }[] } | null>(null);
  const [state, setState] = useState<"ask" | "pass" | "fail">("ask");
  const [reveal, setReveal] = useState(false);
  const [hint, setHint] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const listenCtl = useRef<AbortController | null>(null);

  // 문항을 벗어나면 마이크도 끈다
  useEffect(() => () => listenCtl.current?.abort(), []);

  const detail = (passed: boolean): TestDetail => ({
    sentence_id: item.sentenceId,
    no: item.no,
    ko: item.ko,
    en: item.en,
    passed,
    score: best?.score ?? 0,
    heard: best?.heard ?? "",
    attempts,
  });

  async function listen() {
    setErr(null);
    stopSpeaking();
    setListening(true);
    const ctl = new AbortController();
    listenCtl.current = ctl;
    try {
      const alts = await listenForSentence(item.en, ctl.signal);
      if (!alts) return; // 취소됨
      const n = attempts + 1;
      setAttempts(n);
      if (!alts.length) {
        setErr("소리가 들리지 않았어요. 다시 말해 보세요.");
        if (n >= MAX_ATTEMPTS) setState("fail");
      } else {
        let cur = { score: -1, heard: "", marks: [] as { word: string; ok: boolean }[] };
        for (const a of alts) {
          const r = compareSpeech(item.en, a);
          if (r.score > cur.score) cur = { ...r, heard: a };
        }
        if (!best || cur.score > best.score) setBest(cur);
        if (cur.score >= threshold) setState("pass");
        else if (n >= MAX_ATTEMPTS) setState("fail");
      }
    } catch (e) {
      setErr((e as Error).message);
    }
    setListening(false);
  }

  function giveUp() {
    listenCtl.current?.abort(); // 정답 읽는 소리가 녹음되지 않게
    setListening(false);
    setState("fail");
  }

  useEffect(() => {
    if (state === "pass" || state === "fail") speak(item.en, rate);
  }, [state, item.en, rate]);

  const showAnswer = state !== "ask" || reveal;
  const hintMax = maxHint(item.en);
  const hintButton = (
    <button
      className="w-full rounded-xl bg-amber-400/20 py-3 text-sm font-semibold text-amber-200 disabled:bg-slate-800 disabled:text-slate-500"
      disabled={hint >= hintMax}
      onClick={() => setHint((h) => Math.min(h + 1, hintMax))}
    >
      {hint >= hintMax ? "힌트를 모두 봤어요" : hint ? "💡 힌트 더 보기" : "💡 힌트 보기"}
    </button>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* 작은 화면에서 긴 문장이면 이 영역만 스크롤되고 아래 버튼은 항상 보인다 */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center [justify-content:safe_center] px-6 py-2 text-center">
        <div className="text-xs text-slate-400 mb-3">No. {item.no}</div>
        <div className="text-2xl sm:text-4xl font-semibold leading-snug max-w-3xl">{item.ko}</div>
        {!showAnswer && <Silhouette en={item.en} hint={hint} matched={best?.marks.map((m) => m.ok)} />}

        <div className={`${showAnswer ? "mt-8" : "mt-5"} min-h-28 w-full max-w-2xl`}>
          {state === "pass" && <div className="text-3xl font-bold text-emerald-400 mb-2">⭕ 통과!</div>}
          {state === "fail" && <div className="text-3xl font-bold text-rose-400 mb-2">❌ 아쉬워요</div>}
          {best && (
            <div className="text-lg">
              <span className={`font-bold mr-2 ${best.score >= threshold ? "text-emerald-400" : "text-amber-400"}`}>{best.score}%</span>
              {showAnswer &&
                best.marks.map((m, i) => (
                  <span key={i} className={m.ok ? "text-white" : "text-rose-400 underline decoration-wavy"}>
                    {m.word}{" "}
                  </span>
                ))}
              <div className="text-xs text-slate-400 mt-1">인식: “{best.heard}”</div>
            </div>
          )}
          {showAnswer && (
            <div className="mt-3 text-xl text-emerald-200">
              {item.en}{" "}
              <button className="ml-1 rounded-lg bg-slate-700 px-2 py-1 text-sm align-middle" onClick={() => speak(item.en, rate)}>
                🔊
              </button>
            </div>
          )}
          {err && <p className="text-amber-300 text-sm mt-2">{err}</p>}
          {state === "ask" && recognizable && attempts > 0 && !err && (
            <p className="text-slate-400 text-sm mt-2">
              기준 {threshold}%에 못 미쳤어요. 남은 기회 {MAX_ATTEMPTS - attempts}번
            </p>
          )}
        </div>
      </div>

      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] max-w-xl w-full mx-auto space-y-2">
        {state === "ask" ? (
          recognizable ? (
            <>
              <button
                onClick={listen}
                disabled={listening}
                className={`w-full rounded-2xl py-6 text-2xl font-bold ${listening ? "bg-rose-600 animate-pulse" : "bg-emerald-600 hover:bg-emerald-500"}`}
              >
                {listening ? "🎤 듣는 중… 말해 보세요" : attempts ? "🎤 다시 말하기" : "🎤 영어로 말하기"}
              </button>
              <div className="grid grid-cols-2 gap-2">
                {hintButton}
                <button className="w-full rounded-xl bg-slate-700 py-3 text-sm" onClick={giveUp}>
                  모르겠어요 (정답 보기)
                </button>
              </div>
            </>
          ) : !reveal ? (
            <>
              <button className="w-full rounded-2xl bg-emerald-600 py-6 text-xl font-bold" onClick={() => setReveal(true)}>
                소리내어 말한 뒤 정답 확인
              </button>
              {hintButton}
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button className="rounded-2xl bg-rose-600 py-5 text-lg font-bold" onClick={() => onDone(detail(false))}>
                ❌ 틀렸어요
              </button>
              <button className="rounded-2xl bg-emerald-600 py-5 text-lg font-bold" onClick={() => onDone(detail(true))}>
                ⭕ 맞았어요
              </button>
            </div>
          )
        ) : (
          <button className="w-full rounded-2xl bg-white text-slate-900 py-5 text-xl font-bold" onClick={() => onDone(detail(state === "pass"))}>
            다음 →
          </button>
        )}
      </div>
    </div>
  );
}
